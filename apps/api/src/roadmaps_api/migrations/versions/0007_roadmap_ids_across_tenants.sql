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
    -- answers as a reused key does, naming no constraint (STY-127 S2), for an id in any
    -- tenant, so no later check tells another tenant's id from this one's (STY-128 S3).
    IF p_kind IN ('create', 'import')
        AND (
            v_roadmap_exists
            OR EXISTS (SELECT 1 FROM public.roadmaps AS r WHERE r.id = p_roadmap_id)
        )
    THEN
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
