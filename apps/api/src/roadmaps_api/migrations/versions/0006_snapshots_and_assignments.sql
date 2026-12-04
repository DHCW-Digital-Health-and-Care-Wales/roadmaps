CREATE OR REPLACE FUNCTION public.open_roadmap_change_set_internal(
    p_tenant_id uuid,
    p_roadmap_id uuid,
    p_kind text,
    p_actor_kind text,
    p_actor_person_id uuid,
    p_actor_ref text,
    p_idempotency_key text,
    p_request_hash bytea,
    p_note text DEFAULT NULL,
    p_batch_ref uuid DEFAULT NULL
)
RETURNS TABLE (change_set_id uuid, revision bigint, is_replay boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_xid text := pg_current_xact_id()::text;
    v_base_revision bigint;
    v_roadmap_exists boolean;
    v_new_revision bigint;
    v_change_set_id uuid;
    v_existing record;
BEGIN
    IF p_tenant_id IS NULL THEN
        RAISE EXCEPTION 'tenant context is required' USING ERRCODE = '22023';
    END IF;
    IF p_roadmap_id IS NULL THEN
        RAISE EXCEPTION 'roadmap identifier is required' USING ERRCODE = '22023';
    END IF;
    -- Each kind that stores a new snapshot of one roadmap (ADR-015 History, STY-127 S2).
    IF p_kind IS NULL OR p_kind NOT IN ('create', 'import', 'save', 'retire') THEN
        RAISE EXCEPTION 'invalid roadmap change set kind' USING ERRCODE = '22023';
    END IF;
    IF p_actor_kind IS NULL OR p_actor_kind NOT IN ('person', 'platform_job', 'system')
    THEN
        RAISE EXCEPTION 'invalid change set actor' USING ERRCODE = '22023';
    END IF;
    IF (p_actor_kind = 'person' AND (p_actor_person_id IS NULL OR p_actor_ref IS NOT NULL))
        OR (
            p_actor_kind IN ('platform_job', 'system')
            AND (
                p_actor_person_id IS NOT NULL
                OR p_actor_ref IS NULL
                OR btrim(p_actor_ref) = ''
            )
        )
    THEN
        RAISE EXCEPTION 'invalid change set actor' USING ERRCODE = '22023';
    END IF;
    IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
        RAISE EXCEPTION 'idempotency key is required' USING ERRCODE = '22023';
    END IF;
    IF p_request_hash IS NULL OR octet_length(p_request_hash) <> 32 THEN
        RAISE EXCEPTION 'request hash must be 32 bytes' USING ERRCODE = '22023';
    END IF;
    IF p_note IS NOT NULL AND btrim(p_note) = '' THEN
        RAISE EXCEPTION 'note must not be blank' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.change_sets AS cs
        WHERE cs.opened_xid = v_xid
          AND NOT EXISTS (
              SELECT 1
              FROM public.change_set_signoffs AS s
              WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
          )
    ) THEN
        RAISE EXCEPTION 'another change set is already open in this transaction'
            USING ERRCODE = 'P0001';
    END IF;

    -- Opens on one roadmap queue on its id, which a new roadmap has before its row
    -- (STY-116 D11); then its row is its scope's lock, and a new roadmap starts from 0.
    PERFORM pg_advisory_xact_lock(
        hashtextextended('roadmap:' || p_tenant_id::text || ':' || p_roadmap_id::text, 0)
    );
    SELECT r.revision INTO v_base_revision
    FROM public.roadmaps AS r
    WHERE r.tenant_id = p_tenant_id AND r.id = p_roadmap_id
    FOR UPDATE;
    v_roadmap_exists := FOUND;
    IF NOT v_roadmap_exists THEN
        v_base_revision := 0;
    END IF;

    -- A replay first: a created roadmap exists by the time its retry arrives (STY-127 D2).
    SELECT
        cs.id,
        cs.revision,
        cs.scope,
        cs.scope_id,
        cs.kind,
        cs.actor_kind,
        cs.actor_person_id,
        cs.actor_ref,
        cs.request_hash
    INTO v_existing
    FROM public.change_sets AS cs
    WHERE cs.tenant_id = p_tenant_id AND cs.idempotency_key = p_idempotency_key;

    IF FOUND THEN
        IF v_existing.scope = 'roadmap'
            AND v_existing.scope_id = p_roadmap_id
            AND v_existing.kind = p_kind
            AND v_existing.actor_kind = p_actor_kind
            AND v_existing.actor_person_id IS NOT DISTINCT FROM p_actor_person_id
            AND v_existing.actor_ref IS NOT DISTINCT FROM p_actor_ref
            AND v_existing.request_hash = p_request_hash
        THEN
            RETURN QUERY SELECT v_existing.id, v_existing.revision, true;
            RETURN;
        END IF;
        RAISE EXCEPTION 'idempotency key already used with another payload or actor'
            USING ERRCODE = '23505';
    END IF;

    -- A new roadmap is created or imported, an existing one saved or retired. The first
    -- answers as a reused key does, naming no constraint (STY-127 S2).
    IF p_kind IN ('create', 'import') AND v_roadmap_exists THEN
        RAISE EXCEPTION 'roadmap already exists' USING ERRCODE = '23505';
    END IF;
    IF p_kind IN ('save', 'retire') AND NOT v_roadmap_exists THEN
        RAISE EXCEPTION 'roadmap does not exist' USING ERRCODE = 'P0001';
    END IF;

    v_new_revision := v_base_revision + 1;
    INSERT INTO public.change_sets (
        tenant_id,
        scope,
        scope_id,
        kind,
        actor_kind,
        actor_person_id,
        actor_ref,
        base_revision,
        revision,
        idempotency_key,
        request_hash,
        note,
        batch_ref,
        opened_xid
    ) VALUES (
        p_tenant_id,
        'roadmap',
        p_roadmap_id,
        p_kind,
        p_actor_kind,
        p_actor_person_id,
        p_actor_ref,
        v_base_revision,
        v_new_revision,
        p_idempotency_key,
        p_request_hash,
        p_note,
        p_batch_ref,
        v_xid
    )
    RETURNING id INTO v_change_set_id;

    -- After the change set exists, so the guard admits the move (STY-116 D6).
    IF v_roadmap_exists THEN
        UPDATE public.roadmaps AS r
        SET revision = v_new_revision
        WHERE r.tenant_id = p_tenant_id AND r.id = p_roadmap_id;
    END IF;

    RETURN QUERY SELECT v_change_set_id, v_new_revision, false;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.open_roadmap_change_set(
    p_roadmap_id uuid,
    p_kind text,
    p_idempotency_key text,
    p_request_hash bytea,
    p_note text DEFAULT NULL,
    p_batch_ref uuid DEFAULT NULL
)
RETURNS TABLE (change_set_id uuid, revision bigint, is_replay boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_tenant_id uuid := NULLIF(current_setting('app.tenant_id', true), '')::uuid;
    v_person_id uuid := NULLIF(current_setting('app.person_id', true), '')::uuid;
BEGIN
    IF v_tenant_id IS NULL THEN
        RAISE EXCEPTION 'tenant context is required' USING ERRCODE = '22023';
    END IF;
    IF v_person_id IS NULL THEN
        RAISE EXCEPTION 'person context is required' USING ERRCODE = '22023';
    END IF;
    -- A person creates, saves or retires a roadmap; importing is the seeder's.
    IF p_kind IS NULL OR p_kind NOT IN ('create', 'save', 'retire') THEN
        RAISE EXCEPTION 'invalid roadmap change set kind' USING ERRCODE = '22023';
    END IF;
    RETURN QUERY
    SELECT r.change_set_id, r.revision, r.is_replay
    FROM public.open_roadmap_change_set_internal(
        v_tenant_id,
        p_roadmap_id,
        p_kind,
        'person',
        v_person_id,
        NULL,
        p_idempotency_key,
        p_request_hash,
        p_note,
        p_batch_ref
    ) AS r;
END;
$fn$;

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

    -- The whole of the tenant's lists, active and retired, by key; the definer reads
    -- every tenant's rows, so each read names this one (STY-127 S1).
    INSERT INTO public.snapshots (
        tenant_id, change_set_id, scope, scope_id, schema_version, lists_revision, content
    ) VALUES (
        p_tenant_id,
        p_change_set_id,
        'lists',
        NULL,
        1,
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
            )
        )
    );

    INSERT INTO public.change_set_signoffs (tenant_id, change_set_id, signed_off_xid)
    VALUES (p_tenant_id, p_change_set_id, v_xid);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.sign_off_lists_change_set(p_change_set_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_tenant_id uuid := NULLIF(current_setting('app.tenant_id', true), '')::uuid;
    v_person_id uuid := NULLIF(current_setting('app.person_id', true), '')::uuid;
    v_xid text := pg_current_xact_id()::text;
BEGIN
    IF v_tenant_id IS NULL THEN
        RAISE EXCEPTION 'tenant context is required' USING ERRCODE = '22023';
    END IF;
    IF v_person_id IS NULL THEN
        RAISE EXCEPTION 'person context is required' USING ERRCODE = '22023';
    END IF;
    IF p_change_set_id IS NULL THEN
        RAISE EXCEPTION 'change set identifier is required' USING ERRCODE = '22023';
    END IF;

    -- Only the person who opened it; the internal routine then signs it off.
    IF NOT EXISTS (
        SELECT 1
        FROM public.change_sets AS cs
        WHERE cs.tenant_id = v_tenant_id
          AND cs.id = p_change_set_id
          AND cs.scope = 'lists'
          AND cs.actor_kind = 'person'
          AND cs.actor_person_id = v_person_id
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

    PERFORM public.sign_off_lists_change_set_internal(v_tenant_id, p_change_set_id);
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

    -- The roadmap's content, naming its family and category by key alone, from this
    -- tenant's row only, though the definer reads every tenant's (STY-127 S1).
    INSERT INTO public.snapshots (
        tenant_id, change_set_id, scope, scope_id, schema_version, lists_revision, content
    )
    SELECT
        r.tenant_id,
        cs.id,
        'roadmap',
        r.id,
        1,
        v_lists_revision,
        jsonb_build_object(
            'short_name', r.short_name,
            'slug', r.slug,
            'title_en', r.title_en,
            'title_cy', r.title_cy,
            'published', r.published,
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
            )
        )
    FROM public.change_sets AS cs
    JOIN public.roadmaps AS r ON r.tenant_id = cs.tenant_id AND r.id = cs.scope_id
    WHERE cs.tenant_id = p_tenant_id AND cs.id = p_change_set_id;

    INSERT INTO public.change_set_signoffs (tenant_id, change_set_id, signed_off_xid)
    VALUES (p_tenant_id, p_change_set_id, v_xid);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.sign_off_roadmap_change_set(p_change_set_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_tenant_id uuid := NULLIF(current_setting('app.tenant_id', true), '')::uuid;
    v_person_id uuid := NULLIF(current_setting('app.person_id', true), '')::uuid;
    v_xid text := pg_current_xact_id()::text;
BEGIN
    IF v_tenant_id IS NULL THEN
        RAISE EXCEPTION 'tenant context is required' USING ERRCODE = '22023';
    END IF;
    IF v_person_id IS NULL THEN
        RAISE EXCEPTION 'person context is required' USING ERRCODE = '22023';
    END IF;
    IF p_change_set_id IS NULL THEN
        RAISE EXCEPTION 'change set identifier is required' USING ERRCODE = '22023';
    END IF;

    -- Only the person who opened it; the internal routine then signs it off.
    IF NOT EXISTS (
        SELECT 1
        FROM public.change_sets AS cs
        WHERE cs.tenant_id = v_tenant_id
          AND cs.id = p_change_set_id
          AND cs.scope = 'roadmap'
          AND cs.actor_kind = 'person'
          AND cs.actor_person_id = v_person_id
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

    PERFORM public.sign_off_roadmap_change_set_internal(v_tenant_id, p_change_set_id);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.record_access_change_summary()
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
      AND cs.scope = 'access'
      AND NOT EXISTS (
          SELECT 1
          FROM public.change_set_signoffs AS s
          WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
      )
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'access write requires an open change set'
            USING ERRCODE = 'P0001';
    END IF;

    CASE TG_TABLE_NAME
        WHEN 'roles' THEN
            v_entity_type := 'role';
            v_allowed := ARRAY['name', 'system_key'];
        WHEN 'role_permissions' THEN
            v_entity_type := 'role_permission';
            v_allowed := ARRAY['role_id', 'permission'];
        WHEN 'memberships' THEN
            v_entity_type := 'membership';
            v_allowed := ARRAY['person_id', 'role_id', 'ended_at'];
        WHEN 'roadmap_assignments' THEN
            v_entity_type := 'roadmap_assignment';
            v_allowed := ARRAY['roadmap_id', 'person_id', 'ended_at'];
        WHEN 'invitations' THEN
            -- Explicit allow-list: never records token_hash or email (STY-103 D10).
            v_entity_type := 'invitation';
            v_allowed := ARRAY[
                'provider',
                'role_id',
                'invited_by_kind',
                'invited_by_person_id',
                'issued_by_platform_execution_id',
                'expires_at',
                'revoked_at',
                'revoked_by_kind',
                'revoked_by_person_id',
                'revoked_by_platform_execution_id',
                'redeemed_at',
                'redeemed_by_person_id'
            ];
        ELSE
            RAISE EXCEPTION 'unsupported table for access summary' USING ERRCODE = 'P0001';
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

CREATE FUNCTION public.lock_tenant_scope(p_scope text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_tenant_id uuid := NULLIF(current_setting('app.tenant_id', true), '')::uuid;
    v_person_id uuid := NULLIF(current_setting('app.person_id', true), '')::uuid;
BEGIN
    IF v_tenant_id IS NULL THEN
        RAISE EXCEPTION 'tenant context is required' USING ERRCODE = '22023';
    END IF;
    IF v_person_id IS NULL THEN
        RAISE EXCEPTION 'person context is required' USING ERRCODE = '22023';
    END IF;
    IF p_scope IS NULL OR p_scope NOT IN ('access', 'lists') THEN
        RAISE EXCEPTION 'invalid tenant scope' USING ERRCODE = '22023';
    END IF;

    -- The lock its scope's change set takes on opening, taken earlier: a transaction
    -- that writes several scopes takes its tenant's first, then roadmaps by key, so
    -- writers never deadlock (ADR-015 History, STY-127 S3).
    PERFORM 1
    FROM public.tenant_scopes AS ts
    WHERE ts.tenant_id = v_tenant_id AND ts.scope = p_scope
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'tenant scope lock row not found' USING ERRCODE = 'P0002';
    END IF;
END;
$fn$;
