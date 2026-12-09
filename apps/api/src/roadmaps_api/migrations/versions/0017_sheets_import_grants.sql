CREATE OR REPLACE FUNCTION public.open_lists_change_set_internal(
    p_tenant_id uuid,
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
    v_new_revision bigint;
    v_change_set_id uuid;
    v_existing record;
BEGIN
    IF p_tenant_id IS NULL THEN
        RAISE EXCEPTION 'tenant context is required' USING ERRCODE = '22023';
    END IF;
    -- Snapshots have landed, so an import or a data fix stores one as a list change
    -- does (ADR-015 History, STY-165 S1); `open_lists_change_set` still opens only
    -- `'list_change'`, for a person.
    IF p_kind IS NULL OR p_kind NOT IN ('list_change', 'import', 'migration') THEN
        RAISE EXCEPTION 'invalid lists change set kind' USING ERRCODE = '22023';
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

    SELECT ts.revision INTO v_base_revision
    FROM public.tenant_scopes AS ts
    WHERE ts.tenant_id = p_tenant_id AND ts.scope = 'lists'
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'lists scope lock row not found' USING ERRCODE = 'P0002';
    END IF;

    SELECT
        cs.id,
        cs.revision,
        cs.scope,
        cs.kind,
        cs.actor_kind,
        cs.actor_person_id,
        cs.actor_ref,
        cs.request_hash
    INTO v_existing
    FROM public.change_sets AS cs
    WHERE cs.tenant_id = p_tenant_id AND cs.idempotency_key = p_idempotency_key;

    IF FOUND THEN
        IF v_existing.scope = 'lists'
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

    v_new_revision := v_base_revision + 1;
    UPDATE public.tenant_scopes
    SET revision = v_new_revision, updated_at = now()
    WHERE tenant_id = p_tenant_id AND scope = 'lists';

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
        'lists',
        NULL,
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

    RETURN QUERY SELECT v_change_set_id, v_new_revision, false;
END;
$fn$;
