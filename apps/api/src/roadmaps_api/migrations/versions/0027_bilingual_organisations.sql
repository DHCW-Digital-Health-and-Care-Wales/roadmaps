CREATE OR REPLACE FUNCTION public.sign_off_lists_change_set_internal(
    p_tenant_id uuid,
    p_change_set_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_xid text := pg_current_xact_id()::text;
BEGIN
    IF p_tenant_id IS NULL OR p_change_set_id IS NULL THEN
        RAISE EXCEPTION 'change set identifier is required' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.change_sets AS cs
        WHERE cs.tenant_id = p_tenant_id
          AND cs.id = p_change_set_id
          AND cs.scope = 'lists'
          AND cs.opened_xid = v_xid
          AND NOT EXISTS (
              SELECT 1
              FROM public.change_set_signoffs AS s
              WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
          )
    ) THEN
        RAISE EXCEPTION 'no matching open lists change set in this transaction'
            USING ERRCODE = 'P0001';
    END IF;

    -- The whole of the tenant's four lists, active and retired, by key; the definer
    -- reads every tenant's rows, so each read names this one (STY-127 S1). Version 2
    -- added organisations and tags (STY-130 S3); version 3 adds each category's `key`
    -- and `position` (STY-157 S7), each organisation's `key` (DEF-065 S5) and, from this
    -- revision, its bilingual abbreviation and short name in place of `code` and
    -- `short_name` (STY-272 S5). Snapshots already stored stay as they are.
    INSERT INTO public.snapshots (
        tenant_id, change_set_id, scope, scope_id, schema_version, lists_revision, content
    ) VALUES (
        p_tenant_id,
        p_change_set_id,
        'lists',
        NULL,
        3,
        NULL,
        jsonb_build_object(
            'families',
            (
                SELECT coalesce(
                    jsonb_agg(
                        jsonb_build_object(
                            'id', f.id,
                            'name_en', f.name_en,
                            'name_cy', f.name_cy,
                            'colour', f.colour,
                            'retired_at', to_char(
                                f.retired_at AT TIME ZONE 'UTC',
                                'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
                            )
                        )
                        ORDER BY f.id
                    ),
                    '[]'::jsonb
                )
                FROM public.families AS f
                WHERE f.tenant_id = p_tenant_id
            ),
            'categories',
            (
                SELECT coalesce(
                    jsonb_agg(
                        jsonb_build_object(
                            'id', c.id,
                            'key', c.key,
                            'position', c.position,
                            'name_en', c.name_en,
                            'name_cy', c.name_cy,
                            'retired_at', to_char(
                                c.retired_at AT TIME ZONE 'UTC',
                                'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
                            )
                        )
                        ORDER BY c.id
                    ),
                    '[]'::jsonb
                )
                FROM public.categories AS c
                WHERE c.tenant_id = p_tenant_id
            ),
            'organisations',
            (
                SELECT coalesce(
                    jsonb_agg(
                        jsonb_build_object(
                            'id', o.id,
                            'key', o.key,
                            'abbreviation_en', o.abbreviation_en,
                            'abbreviation_cy', o.abbreviation_cy,
                            'short_name_en', o.short_name_en,
                            'short_name_cy', o.short_name_cy,
                            'name_en', o.name_en,
                            'name_cy', o.name_cy,
                            'national', o.national,
                            'retired_at', to_char(
                                o.retired_at AT TIME ZONE 'UTC',
                                'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
                            )
                        )
                        ORDER BY o.id
                    ),
                    '[]'::jsonb
                )
                FROM public.organisations AS o
                WHERE o.tenant_id = p_tenant_id
            ),
            'tags',
            (
                SELECT coalesce(
                    jsonb_agg(
                        jsonb_build_object(
                            'id', t.id,
                            'name_en', t.name_en,
                            'name_cy', t.name_cy,
                            'retired_at', to_char(
                                t.retired_at AT TIME ZONE 'UTC',
                                'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
                            )
                        )
                        ORDER BY t.id
                    ),
                    '[]'::jsonb
                )
                FROM public.tags AS t
                WHERE t.tenant_id = p_tenant_id
            )
        )
    );

    INSERT INTO public.change_set_signoffs (tenant_id, change_set_id, signed_off_xid)
    VALUES (p_tenant_id, p_change_set_id, v_xid);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.record_lists_change_summary()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_xid text := pg_current_xact_id()::text;
    v_open record;
    v_entity_type text;
    v_allowed text[];
    v_old_json jsonb;
    v_new_json jsonb;
    v_filtered jsonb;
    v_col text;
BEGIN
    SELECT cs.id, cs.tenant_id
    INTO v_open
    FROM public.change_sets AS cs
    WHERE cs.opened_xid = v_xid
      AND cs.scope = 'lists'
      AND NOT EXISTS (
          SELECT 1
          FROM public.change_set_signoffs AS s
          WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
      )
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'lists write requires an open change set'
            USING ERRCODE = 'P0001';
    END IF;

    -- Explicit allow-lists: never the row's keys, tenant or timestamps of record.
    CASE TG_TABLE_NAME
        WHEN 'families' THEN
            v_entity_type := 'family';
            v_allowed := ARRAY['name_en', 'name_cy', 'colour', 'retired_at'];
        WHEN 'categories' THEN
            v_entity_type := 'category';
            v_allowed := ARRAY['key', 'position', 'name_en', 'name_cy', 'retired_at'];
        WHEN 'organisations' THEN
            v_entity_type := 'organisation';
            v_allowed := ARRAY[
                'key', 'abbreviation_en', 'abbreviation_cy', 'short_name_en', 'short_name_cy',
                'name_en', 'name_cy', 'national', 'retired_at'
            ];
        WHEN 'tags' THEN
            v_entity_type := 'tag';
            v_allowed := ARRAY['name_en', 'name_cy', 'retired_at'];
        ELSE
            RAISE EXCEPTION 'unsupported table for lists summary' USING ERRCODE = 'P0001';
    END CASE;

    IF TG_OP = 'INSERT' THEN
        v_new_json := to_jsonb(NEW);
        SELECT jsonb_object_agg(col, v_new_json -> col)
        INTO v_filtered
        FROM unnest(v_allowed) AS col;

        INSERT INTO public.change_summaries (
            tenant_id, change_set_id, entity_type, entity_id,
            action, field, old_value, new_value
        ) VALUES (
            NEW.tenant_id, v_open.id, v_entity_type, NEW.id,
            'added', NULL, NULL, v_filtered
        );
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        v_old_json := to_jsonb(OLD);
        SELECT jsonb_object_agg(col, v_old_json -> col)
        INTO v_filtered
        FROM unnest(v_allowed) AS col;

        INSERT INTO public.change_summaries (
            tenant_id, change_set_id, entity_type, entity_id,
            action, field, old_value, new_value
        ) VALUES (
            OLD.tenant_id, v_open.id, v_entity_type, OLD.id,
            'removed', NULL, v_filtered, NULL
        );
        RETURN OLD;
    ELSE
        v_old_json := to_jsonb(OLD);
        v_new_json := to_jsonb(NEW);
        FOREACH v_col IN ARRAY v_allowed LOOP
            IF (v_old_json -> v_col) IS DISTINCT FROM (v_new_json -> v_col) THEN
                INSERT INTO public.change_summaries (
                    tenant_id, change_set_id, entity_type, entity_id,
                    action, field, old_value, new_value
                ) VALUES (
                    NEW.tenant_id, v_open.id, v_entity_type, NEW.id,
                    'changed', v_col, v_old_json -> v_col, v_new_json -> v_col
                );
            END IF;
        END LOOP;
        RETURN NEW;
    END IF;
END;
$fn$;
