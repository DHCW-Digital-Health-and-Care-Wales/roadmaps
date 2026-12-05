CREATE FUNCTION public.guard_roadmap_item_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_xid text := pg_current_xact_id()::text;
    v_open record;
    v_row_tenant_id uuid;
    v_row_roadmap_id uuid;
BEGIN
    SELECT cs.id, cs.tenant_id, cs.scope, cs.scope_id
    INTO v_open
    FROM public.change_sets AS cs
    WHERE cs.opened_xid = v_xid
      AND NOT EXISTS (
          SELECT 1
          FROM public.change_set_signoffs AS s
          WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
      )
    LIMIT 1;

    IF NOT FOUND THEN
        IF EXISTS (
            SELECT 1 FROM public.change_set_signoffs AS s WHERE s.signed_off_xid = v_xid
        ) THEN
            RAISE EXCEPTION 'write after change set sign-off is forbidden'
                USING ERRCODE = 'P0001';
        END IF;
        RAISE EXCEPTION 'roadmap write requires an open change set'
            USING ERRCODE = 'P0001';
    END IF;

    IF v_open.scope <> 'roadmap' THEN
        RAISE EXCEPTION 'write outside open change set scope' USING ERRCODE = 'P0001';
    END IF;

    -- An item's links are added or removed, and its keys never change (STY-135 S3).
    IF TG_OP = 'UPDATE' THEN
        IF TG_TABLE_NAME <> 'roadmap_items' THEN
            RAISE EXCEPTION 'roadmap item links are never updated' USING ERRCODE = 'P0001';
        END IF;
        IF OLD.id IS DISTINCT FROM NEW.id
            OR OLD.tenant_id IS DISTINCT FROM NEW.tenant_id
            OR OLD.roadmap_id IS DISTINCT FROM NEW.roadmap_id
        THEN
            RAISE EXCEPTION 'roadmap item keys never change' USING ERRCODE = 'P0001';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        v_row_tenant_id := OLD.tenant_id;
        v_row_roadmap_id := OLD.roadmap_id;
    ELSE
        v_row_tenant_id := NEW.tenant_id;
        v_row_roadmap_id := NEW.roadmap_id;
    END IF;

    -- One roadmap per change set: the one it was opened on, in its tenant.
    IF v_row_tenant_id IS DISTINCT FROM v_open.tenant_id
        OR v_row_roadmap_id IS DISTINCT FROM v_open.scope_id
    THEN
        RAISE EXCEPTION 'write outside open change set scope' USING ERRCODE = 'P0001';
    END IF;

    RETURN NULL;
END;
$fn$;

CREATE FUNCTION public.record_roadmap_item_change_summary()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_xid text := pg_current_xact_id()::text;
    v_open record;
    v_entity_type text;
    -- The list entry a link names; NULL for an item.
    v_link_column text;
    -- Explicit allow-list: never the item's keys or timestamps of record.
    v_allowed text[] := ARRAY[
        'placement', 'position', 'title_en', 'title_cy',
        'description_en', 'description_cy', 'expected_outcome_en', 'expected_outcome_cy',
        'phase_en', 'phase_cy', 'details_en', 'details_cy'
    ];
    v_old_json jsonb;
    v_new_json jsonb;
    v_filtered jsonb;
    v_col text;
BEGIN
    SELECT cs.id
    INTO v_open
    FROM public.change_sets AS cs
    WHERE cs.opened_xid = v_xid
      AND cs.scope = 'roadmap'
      AND NOT EXISTS (
          SELECT 1
          FROM public.change_set_signoffs AS s
          WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
      )
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'roadmap write requires an open change set'
            USING ERRCODE = 'P0001';
    END IF;

    CASE TG_TABLE_NAME
        WHEN 'roadmap_items' THEN
            v_entity_type := 'roadmap_item';
        WHEN 'item_tags' THEN
            v_entity_type := 'item_tag';
            v_link_column := 'tag_id';
        WHEN 'item_organisations' THEN
            v_entity_type := 'item_organisation';
            v_link_column := 'organisation_id';
        ELSE
            RAISE EXCEPTION 'unsupported table for roadmap item summary'
                USING ERRCODE = 'P0001';
    END CASE;

    -- A link is summarised on its item, naming the entry it adds or removes; its columns
    -- are read by name, since this routine also fires on `roadmap_items`, which has none.
    IF v_link_column IS NOT NULL THEN
        IF TG_OP = 'INSERT' THEN
            v_new_json := to_jsonb(NEW);
            INSERT INTO public.change_summaries (
                tenant_id, change_set_id, entity_type, entity_id,
                action, field, old_value, new_value
            ) VALUES (
                NEW.tenant_id, v_open.id, v_entity_type, (v_new_json ->> 'item_id')::uuid,
                'added', NULL, NULL,
                jsonb_build_object(v_link_column, v_new_json -> v_link_column)
            );
            RETURN NEW;
        ELSIF TG_OP = 'DELETE' THEN
            v_old_json := to_jsonb(OLD);
            INSERT INTO public.change_summaries (
                tenant_id, change_set_id, entity_type, entity_id,
                action, field, old_value, new_value
            ) VALUES (
                OLD.tenant_id, v_open.id, v_entity_type, (v_old_json ->> 'item_id')::uuid,
                'removed', NULL,
                jsonb_build_object(v_link_column, v_old_json -> v_link_column), NULL
            );
            RETURN OLD;
        END IF;
        RAISE EXCEPTION 'roadmap item links are never updated' USING ERRCODE = 'P0001';
    END IF;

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

CREATE OR REPLACE FUNCTION public.sign_off_roadmap_change_set_internal(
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
    v_lists_revision bigint;
BEGIN
    IF p_tenant_id IS NULL OR p_change_set_id IS NULL THEN
        RAISE EXCEPTION 'change set identifier is required' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.change_sets AS cs
        WHERE cs.tenant_id = p_tenant_id
          AND cs.id = p_change_set_id
          AND cs.scope = 'roadmap'
          AND cs.opened_xid = v_xid
          AND NOT EXISTS (
              SELECT 1
              FROM public.change_set_signoffs AS s
              WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
          )
    ) THEN
        RAISE EXCEPTION 'no matching open roadmap change set in this transaction'
            USING ERRCODE = 'P0001';
    END IF;

    -- Every signed-off change set leaves its roadmap at its revision (STY-116 D11).
    IF NOT EXISTS (
        SELECT 1
        FROM public.change_sets AS cs
        JOIN public.roadmaps AS r
          ON r.tenant_id = cs.tenant_id AND r.id = cs.scope_id AND r.revision = cs.revision
        WHERE cs.tenant_id = p_tenant_id AND cs.id = p_change_set_id
    ) THEN
        RAISE EXCEPTION 'roadmap change set has no roadmap at its revision'
            USING ERRCODE = 'P0001';
    END IF;

    -- The lists revision the roadmap was written against (ADR-015 History).
    SELECT ts.revision INTO v_lists_revision
    FROM public.tenant_scopes AS ts
    WHERE ts.tenant_id = p_tenant_id AND ts.scope = 'lists';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'lists scope lock row not found' USING ERRCODE = 'P0002';
    END IF;

    -- The roadmap's content, naming its family and category by key alone, and its items
    -- in their page's order, each naming its tags and organisations by key. Every read
    -- names this tenant and roadmap, though the definer reads every tenant's rows
    -- (STY-127 S1). Version 2 adds the items and leaves out the interim `published`;
    -- version 1 snapshots stay as stored (STY-135 S4).
    INSERT INTO public.snapshots (
        tenant_id, change_set_id, scope, scope_id, schema_version, lists_revision, content
    )
    SELECT
        r.tenant_id,
        cs.id,
        'roadmap',
        r.id,
        2,
        v_lists_revision,
        jsonb_build_object(
            'short_name', r.short_name,
            'slug', r.slug,
            'title_en', r.title_en,
            'title_cy', r.title_cy,
            'family_id', r.family_id,
            'category_id', r.category_id,
            'status_label_en', r.status_label_en,
            'status_label_cy', r.status_label_cy,
            'product_lead', r.product_lead,
            'last_updated', r.last_updated,
            'vision_en', r.vision_en,
            'vision_cy', r.vision_cy,
            'service_description_en', r.service_description_en,
            'service_description_cy', r.service_description_cy,
            'retired_at', to_char(
                r.retired_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
            ),
            'items',
            (
                SELECT coalesce(
                    jsonb_agg(
                        jsonb_build_object(
                            'id', i.id,
                            'placement', i.placement,
                            'position', i.position,
                            'title_en', i.title_en,
                            'title_cy', i.title_cy,
                            'description_en', i.description_en,
                            'description_cy', i.description_cy,
                            'expected_outcome_en', i.expected_outcome_en,
                            'expected_outcome_cy', i.expected_outcome_cy,
                            'phase_en', i.phase_en,
                            'phase_cy', i.phase_cy,
                            'details_en', i.details_en,
                            'details_cy', i.details_cy,
                            'tag_ids',
                            (
                                SELECT coalesce(
                                    jsonb_agg(it.tag_id ORDER BY it.tag_id), '[]'::jsonb
                                )
                                FROM public.item_tags AS it
                                WHERE it.tenant_id = r.tenant_id
                                  AND it.roadmap_id = r.id
                                  AND it.item_id = i.id
                            ),
                            'organisation_ids',
                            (
                                SELECT coalesce(
                                    jsonb_agg(io.organisation_id ORDER BY io.organisation_id),
                                    '[]'::jsonb
                                )
                                FROM public.item_organisations AS io
                                WHERE io.tenant_id = r.tenant_id
                                  AND io.roadmap_id = r.id
                                  AND io.item_id = i.id
                            )
                        )
                        ORDER BY
                            array_position(
                                ARRAY[
                                    'recently-delivered', 'now', 'next', 'later',
                                    'delivered-this-year', 'not-doing'
                                ],
                                i.placement
                            ),
                            i.position
                    ),
                    '[]'::jsonb
                )
                FROM public.roadmap_items AS i
                WHERE i.tenant_id = r.tenant_id AND i.roadmap_id = r.id
            )
        )
    FROM public.change_sets AS cs
    JOIN public.roadmaps AS r ON r.tenant_id = cs.tenant_id AND r.id = cs.scope_id
    WHERE cs.tenant_id = p_tenant_id AND cs.id = p_change_set_id;

    INSERT INTO public.change_set_signoffs (tenant_id, change_set_id, signed_off_xid)
    VALUES (p_tenant_id, p_change_set_id, v_xid);
END;
$fn$;
