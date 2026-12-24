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

    -- A tag's history is its change summaries, so a change set that wrote tags alone, or
    -- nothing, stores no snapshot (CHO-134 D2). Naming the one type that stores none means
    -- that a fifth list would store one.
    IF EXISTS (
        SELECT 1
        FROM public.change_summaries AS sm
        WHERE sm.tenant_id = p_tenant_id
          AND sm.change_set_id = p_change_set_id
          AND sm.entity_type <> 'tag'
    ) THEN
        -- Version 4: the whole of the tenant's families, categories and organisations, active
        -- and retired, by key, and never its tags. The definer reads every tenant's rows, so
        -- each read names this one (STY-127 S1). Snapshots already stored stay as they are.
        INSERT INTO public.snapshots (
            tenant_id, change_set_id, scope, scope_id, schema_version, lists_revision, content
        ) VALUES (
            p_tenant_id,
            p_change_set_id,
            'lists',
            NULL,
            4,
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
                )
            )
        );
    END IF;

    INSERT INTO public.change_set_signoffs (tenant_id, change_set_id, signed_off_xid)
    VALUES (p_tenant_id, p_change_set_id, v_xid);
END;
$fn$;
