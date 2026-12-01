CREATE FUNCTION public.open_access_change_set_internal(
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
    IF p_kind IS NULL OR p_kind NOT IN ('access_change', 'import', 'migration') THEN
        RAISE EXCEPTION 'invalid access change set kind' USING ERRCODE = '22023';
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
    WHERE ts.tenant_id = p_tenant_id AND ts.scope = 'access'
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'access scope lock row not found' USING ERRCODE = 'P0002';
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
        IF v_existing.scope = 'access'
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
    WHERE tenant_id = p_tenant_id AND scope = 'access';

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
        'access',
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

CREATE FUNCTION public.open_access_change_set(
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
    RETURN QUERY
    SELECT r.change_set_id, r.revision, r.is_replay
    FROM public.open_access_change_set_internal(
        v_tenant_id,
        'access_change',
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

CREATE FUNCTION public.sign_off_access_change_set_internal(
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
          AND cs.scope = 'access'
          AND cs.opened_xid = v_xid
          AND NOT EXISTS (
              SELECT 1
              FROM public.change_set_signoffs AS s
              WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
          )
    ) THEN
        RAISE EXCEPTION 'no matching open access change set in this transaction'
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.change_set_signoffs (tenant_id, change_set_id, signed_off_xid)
    VALUES (p_tenant_id, p_change_set_id, v_xid);
END;
$fn$;

CREATE FUNCTION public.sign_off_access_change_set(p_change_set_id uuid)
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

    IF NOT EXISTS (
        SELECT 1
        FROM public.change_sets AS cs
        WHERE cs.tenant_id = v_tenant_id
          AND cs.id = p_change_set_id
          AND cs.scope = 'access'
          AND cs.actor_kind = 'person'
          AND cs.actor_person_id = v_person_id
          AND cs.opened_xid = v_xid
          AND NOT EXISTS (
              SELECT 1
              FROM public.change_set_signoffs AS s
              WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
          )
    ) THEN
        RAISE EXCEPTION 'no matching open access change set in this transaction'
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.change_set_signoffs (tenant_id, change_set_id, signed_off_xid)
    VALUES (v_tenant_id, p_change_set_id, v_xid);
END;
$fn$;

CREATE FUNCTION public.guard_access_working_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_xid text := pg_current_xact_id()::text;
    v_open record;
    v_row_tenant_id uuid;
BEGIN
    SELECT cs.id, cs.tenant_id, cs.scope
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
        RAISE EXCEPTION 'access write requires an open change set'
            USING ERRCODE = 'P0001';
    END IF;

    IF v_open.scope <> 'access' THEN
        RAISE EXCEPTION 'write outside open change set scope' USING ERRCODE = 'P0001';
    END IF;

    IF TG_OP = 'DELETE' THEN
        v_row_tenant_id := OLD.tenant_id;
    ELSIF TG_OP = 'INSERT' THEN
        v_row_tenant_id := NEW.tenant_id;
    ELSE
        IF OLD.tenant_id IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'write outside open change set scope' USING ERRCODE = 'P0001';
        END IF;
        v_row_tenant_id := NEW.tenant_id;
    END IF;

    IF v_row_tenant_id IS DISTINCT FROM v_open.tenant_id THEN
        RAISE EXCEPTION 'write outside open change set scope' USING ERRCODE = 'P0001';
    END IF;

    RETURN NULL;
END;
$fn$;

CREATE FUNCTION public.record_access_change_summary()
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

CREATE FUNCTION public.verify_change_set_signed_off()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.change_set_signoffs AS s
        WHERE s.tenant_id = NEW.tenant_id AND s.change_set_id = NEW.id
    ) THEN
        RAISE EXCEPTION 'change set was not signed off before commit'
            USING ERRCODE = 'P0001';
    END IF;
    RETURN NULL;
END;
$fn$;

CREATE FUNCTION public.forbid_immutable_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
BEGIN
    RAISE EXCEPTION 'history and audit records are immutable' USING ERRCODE = 'P0001';
END;
$fn$;
