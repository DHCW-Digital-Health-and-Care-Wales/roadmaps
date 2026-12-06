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
    -- Each kind that stores a new snapshot of one roadmap (ADR-015 History, STY-127 S2),
    -- and those that pin or unpin one it already stores (STY-140 S2).
    IF p_kind IS NULL
        OR p_kind NOT IN ('create', 'import', 'save', 'retire', 'publish', 'unpublish')
    THEN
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

    -- A new roadmap is created or imported, an existing one saved, retired, published or
    -- unpublished. The first answers as a reused key does, naming no constraint (STY-127
    -- S2), for an id in any tenant, so no later check tells another tenant's id from this
    -- one's (STY-128 S3).
    IF p_kind IN ('create', 'import')
        AND (
            v_roadmap_exists
            OR EXISTS (SELECT 1 FROM public.roadmaps AS r WHERE r.id = p_roadmap_id)
        )
    THEN
        RAISE EXCEPTION 'roadmap already exists' USING ERRCODE = '23505';
    END IF;
    IF p_kind IN ('save', 'retire', 'publish', 'unpublish') AND NOT v_roadmap_exists THEN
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
    -- A person creates, saves, retires, publishes or unpublishes a roadmap; importing is
    -- the seeder's (STY-140 S2).
    IF p_kind IS NULL
        OR p_kind NOT IN ('create', 'save', 'retire', 'publish', 'unpublish')
    THEN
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

CREATE OR REPLACE FUNCTION public.guard_roadmap_working_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_xid text := pg_current_xact_id()::text;
    v_open record;
    v_row_tenant_id uuid;
    v_row_id uuid;
BEGIN
    SELECT cs.id, cs.tenant_id, cs.scope, cs.scope_id, cs.kind, cs.revision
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

    IF TG_OP = 'DELETE' THEN
        v_row_tenant_id := OLD.tenant_id;
        v_row_id := OLD.id;
    ELSE
        IF TG_OP = 'UPDATE' AND (
            OLD.tenant_id IS DISTINCT FROM NEW.tenant_id
            OR OLD.id IS DISTINCT FROM NEW.id
        ) THEN
            RAISE EXCEPTION 'write outside open change set scope' USING ERRCODE = 'P0001';
        END IF;
        v_row_tenant_id := NEW.tenant_id;
        v_row_id := NEW.id;
    END IF;

    -- One roadmap per change set: the one it was opened on, in its tenant.
    IF v_row_tenant_id IS DISTINCT FROM v_open.tenant_id
        OR v_row_id IS DISTINCT FROM v_open.scope_id
    THEN
        RAISE EXCEPTION 'write outside open change set scope' USING ERRCODE = 'P0001';
    END IF;

    -- The revision is the change set's: only opening it moves it on (STY-116 D6).
    IF TG_OP <> 'DELETE' AND NEW.revision IS DISTINCT FROM v_open.revision THEN
        RAISE EXCEPTION 'roadmap revision does not match its change set'
            USING ERRCODE = 'P0001';
    END IF;

    -- Publishing and unpublishing change no draft content: the open's revision move is
    -- their one write to the roadmap (STY-140 S2).
    IF v_open.kind IN ('publish', 'unpublish')
        AND (
            TG_OP <> 'UPDATE'
            OR (to_jsonb(OLD) - 'revision') IS DISTINCT FROM (to_jsonb(NEW) - 'revision')
        )
    THEN
        RAISE EXCEPTION 'roadmap content is not written when publishing'
            USING ERRCODE = 'P0001';
    END IF;

    RETURN NULL;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.record_roadmap_change_summary()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_xid text := pg_current_xact_id()::text;
    v_open record;
    -- Explicit allow-list: never the row's keys, revision or timestamps of record, nor the
    -- frozen interim `published`, which `publications` replaces (STY-140 S3).
    v_allowed text[] := ARRAY[
        'short_name', 'slug', 'title_en', 'title_cy',
        'family_id', 'category_id', 'status_label_en', 'status_label_cy',
        'product_lead', 'last_updated', 'vision_en', 'vision_cy',
        'service_description_en', 'service_description_cy', 'retired_at'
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

    IF TG_OP = 'INSERT' THEN
        v_new_json := to_jsonb(NEW);
        SELECT jsonb_object_agg(col, v_new_json -> col)
        INTO v_filtered
        FROM unnest(v_allowed) AS col;

        INSERT INTO public.change_summaries (
            tenant_id, change_set_id, entity_type, entity_id,
            action, field, old_value, new_value
        ) VALUES (
            NEW.tenant_id, v_open.id, 'roadmap', NEW.id,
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
            OLD.tenant_id, v_open.id, 'roadmap', OLD.id,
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
                    NEW.tenant_id, v_open.id, 'roadmap', NEW.id,
                    'changed', v_col, v_old_json -> v_col, v_new_json -> v_col
                );
            END IF;
        END LOOP;
        RETURN NEW;
    END IF;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.guard_roadmap_item_write()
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
    SELECT cs.id, cs.tenant_id, cs.scope, cs.scope_id, cs.kind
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

    -- Publishing and unpublishing change no draft content (STY-140 S2).
    IF v_open.kind IN ('publish', 'unpublish') THEN
        RAISE EXCEPTION 'roadmap content is not written when publishing'
            USING ERRCODE = 'P0001';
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

CREATE FUNCTION public.guard_publication_write()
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
    -- A publication is ended, never deleted (STY-140 S1, D3).
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'publications are never deleted' USING ERRCODE = 'P0001';
    END IF;

    SELECT cs.id, cs.tenant_id, cs.scope, cs.scope_id, cs.kind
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
        RAISE EXCEPTION 'publication write requires an open change set'
            USING ERRCODE = 'P0001';
    END IF;

    IF TG_OP = 'UPDATE' THEN
        -- Only `ended_at` and `ended_by_change_set_id` change, once.
        IF OLD.id IS DISTINCT FROM NEW.id
            OR OLD.tenant_id IS DISTINCT FROM NEW.tenant_id
            OR OLD.roadmap_id IS DISTINCT FROM NEW.roadmap_id
            OR OLD.snapshot_id IS DISTINCT FROM NEW.snapshot_id
            OR OLD.published_by_change_set_id IS DISTINCT FROM NEW.published_by_change_set_id
            OR OLD.published_at IS DISTINCT FROM NEW.published_at
        THEN
            RAISE EXCEPTION 'a publication changes only by ending' USING ERRCODE = 'P0001';
        END IF;
    END IF;

    v_row_tenant_id := NEW.tenant_id;
    v_row_roadmap_id := NEW.roadmap_id;

    -- One roadmap per change set: the one it was opened on, in its tenant.
    IF v_open.scope <> 'roadmap'
        OR v_row_tenant_id IS DISTINCT FROM v_open.tenant_id
        OR v_row_roadmap_id IS DISTINCT FROM v_open.scope_id
    THEN
        RAISE EXCEPTION 'write outside open change set scope' USING ERRCODE = 'P0001';
    END IF;

    IF TG_OP = 'INSERT' THEN
        -- Only publishing adds one, active and naming itself, and never on a retired
        -- roadmap (ADR-015 Publication, STY-140 D4).
        IF v_open.kind <> 'publish'
            OR NEW.published_by_change_set_id IS DISTINCT FROM v_open.id
            OR NEW.ended_at IS NOT NULL
            OR NEW.ended_by_change_set_id IS NOT NULL
        THEN
            RAISE EXCEPTION 'a publication is added only by publishing'
                USING ERRCODE = 'P0001';
        END IF;
        IF EXISTS (
            SELECT 1
            FROM public.roadmaps AS r
            WHERE r.tenant_id = v_open.tenant_id
              AND r.id = v_open.scope_id
              AND r.retired_at IS NOT NULL
        ) THEN
            RAISE EXCEPTION 'a retired roadmap is not published' USING ERRCODE = 'P0001';
        END IF;
        RETURN NULL;
    END IF;

    -- Publishing again, unpublishing or retiring ends an active one, naming itself.
    IF v_open.kind NOT IN ('publish', 'unpublish', 'retire')
        OR OLD.ended_at IS NOT NULL
        OR NEW.ended_at IS NULL
        OR NEW.ended_by_change_set_id IS DISTINCT FROM v_open.id
    THEN
        RAISE EXCEPTION 'a publication is ended only by publishing, unpublishing or retiring'
            USING ERRCODE = 'P0001';
    END IF;

    RETURN NULL;
END;
$fn$;

CREATE FUNCTION public.record_publication_change_summary()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_xid text := pg_current_xact_id()::text;
    v_open record;
    -- Explicit allow-list: never the row's keys.
    v_allowed text[] := ARRAY[
        'roadmap_id', 'snapshot_id', 'published_by_change_set_id', 'published_at',
        'ended_at', 'ended_by_change_set_id'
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
        RAISE EXCEPTION 'publication write requires an open change set'
            USING ERRCODE = 'P0001';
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
            NEW.tenant_id, v_open.id, 'publication', NEW.id,
            'added', NULL, NULL, v_filtered
        );
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        v_old_json := to_jsonb(OLD);
        v_new_json := to_jsonb(NEW);
        FOREACH v_col IN ARRAY v_allowed LOOP
            IF (v_old_json -> v_col) IS DISTINCT FROM (v_new_json -> v_col) THEN
                INSERT INTO public.change_summaries (
                    tenant_id, change_set_id, entity_type, entity_id,
                    action, field, old_value, new_value
                ) VALUES (
                    NEW.tenant_id, v_open.id, 'publication', NEW.id,
                    'changed', v_col, v_old_json -> v_col, v_new_json -> v_col
                );
            END IF;
        END LOOP;
        RETURN NEW;
    END IF;
    -- The guard, which runs first, refuses a delete already.
    RAISE EXCEPTION 'publications are never deleted' USING ERRCODE = 'P0001';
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
    v_kind text;
    v_roadmap_id uuid;
BEGIN
    IF p_tenant_id IS NULL OR p_change_set_id IS NULL THEN
        RAISE EXCEPTION 'change set identifier is required' USING ERRCODE = '22023';
    END IF;

    SELECT cs.kind, cs.scope_id
    INTO v_kind, v_roadmap_id
    FROM public.change_sets AS cs
    WHERE cs.tenant_id = p_tenant_id
      AND cs.id = p_change_set_id
      AND cs.scope = 'roadmap'
      AND cs.opened_xid = v_xid
      AND NOT EXISTS (
          SELECT 1
          FROM public.change_set_signoffs AS s
          WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
      );
    IF NOT FOUND THEN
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

    -- A retired roadmap is never left published, whatever retired it (ADR-015
    -- Publication, STY-140 D4).
    IF EXISTS (
        SELECT 1
        FROM public.roadmaps AS r
        JOIN public.publications AS p
          ON p.tenant_id = r.tenant_id AND p.roadmap_id = r.id AND p.ended_at IS NULL
        WHERE r.tenant_id = p_tenant_id AND r.id = v_roadmap_id AND r.retired_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'a retired roadmap is still published' USING ERRCODE = 'P0001';
    END IF;

    -- Publishing leaves its own publication active, and unpublishing ends one and leaves
    -- none; both pin a snapshot already stored rather than storing one (ADR-015 History,
    -- STY-140 S2).
    IF v_kind = 'publish' THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.publications AS p
            WHERE p.tenant_id = p_tenant_id
              AND p.roadmap_id = v_roadmap_id
              AND p.published_by_change_set_id = p_change_set_id
              AND p.ended_at IS NULL
        ) THEN
            RAISE EXCEPTION 'publish change set published nothing' USING ERRCODE = 'P0001';
        END IF;
    ELSIF v_kind = 'unpublish' THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.publications AS p
            WHERE p.tenant_id = p_tenant_id
              AND p.roadmap_id = v_roadmap_id
              AND p.ended_by_change_set_id = p_change_set_id
        ) OR EXISTS (
            SELECT 1
            FROM public.publications AS p
            WHERE p.tenant_id = p_tenant_id
              AND p.roadmap_id = v_roadmap_id
              AND p.ended_at IS NULL
        ) THEN
            RAISE EXCEPTION 'unpublish change set left the roadmap published or unchanged'
                USING ERRCODE = 'P0001';
        END IF;
    END IF;

    IF v_kind IN ('publish', 'unpublish') THEN
        INSERT INTO public.change_set_signoffs (tenant_id, change_set_id, signed_off_xid)
        VALUES (p_tenant_id, p_change_set_id, v_xid);
        RETURN;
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
