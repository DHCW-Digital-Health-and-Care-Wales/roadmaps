CREATE FUNCTION public.create_sign_in_transaction(
    p_state_hash bytea,
    p_cookie_token_hash bytea,
    p_nonce text,
    p_code_verifier text,
    p_provider text,
    p_issuer text,
    p_purpose text,
    p_return_path text,
    p_invitation_id uuid DEFAULT NULL,
    p_initiating_session_id uuid DEFAULT NULL,
    p_initiating_person_id uuid DEFAULT NULL,
    p_ttl_seconds integer DEFAULT 600
)
RETURNS TABLE (transaction_id uuid, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_now timestamptz := now();
    v_expires_at timestamptz;
    v_id uuid;
BEGIN
    -- Only 'sign-in' transactions are accepted until STY-110 / EPC-028 add validated
    -- invitation-redemption and identity-link paths.
    IF p_purpose IS DISTINCT FROM 'sign-in' THEN
        RAISE EXCEPTION 'unsupported transaction purpose' USING ERRCODE = '22023';
    END IF;
    IF p_ttl_seconds IS NULL OR p_ttl_seconds < 1 OR p_ttl_seconds > 600 THEN
        RAISE EXCEPTION 'invalid transaction ttl' USING ERRCODE = '22023';
    END IF;
    v_expires_at := v_now + make_interval(secs => p_ttl_seconds);
    INSERT INTO public.sign_in_transactions (
        state_hash,
        cookie_token_hash,
        nonce,
        code_verifier,
        provider,
        issuer,
        purpose,
        return_path,
        invitation_id,
        initiating_session_id,
        initiating_person_id,
        created_at,
        expires_at
    )
    VALUES (
        p_state_hash,
        p_cookie_token_hash,
        p_nonce,
        p_code_verifier,
        p_provider,
        p_issuer,
        p_purpose,
        p_return_path,
        p_invitation_id,
        p_initiating_session_id,
        p_initiating_person_id,
        v_now,
        v_expires_at
    )
    RETURNING id INTO v_id;

    RETURN QUERY SELECT v_id, v_expires_at;
END;
$fn$;

CREATE FUNCTION public.consume_sign_in_transaction(
    p_state_hash bytea,
    p_cookie_token_hashes bytea[],
    p_provider text,
    p_issuer text
)
RETURNS TABLE (
    transaction_id uuid,
    nonce text,
    code_verifier text,
    provider text,
    issuer text,
    purpose text,
    return_path text,
    invitation_id uuid,
    initiating_session_id uuid,
    initiating_person_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
BEGIN
    IF p_state_hash IS NULL OR octet_length(p_state_hash) <> 32 THEN
        RETURN;
    END IF;
    IF p_cookie_token_hashes IS NULL OR cardinality(p_cookie_token_hashes) = 0 THEN
        RETURN;
    END IF;

    RETURN QUERY
    UPDATE public.sign_in_transactions AS tx
    SET consumed_at = now()
    WHERE tx.state_hash = p_state_hash
      AND tx.cookie_token_hash = ANY(p_cookie_token_hashes)
      AND tx.provider = p_provider
      AND tx.issuer = p_issuer
      AND tx.consumed_at IS NULL
      AND tx.expires_at > now()
    RETURNING
        tx.id,
        tx.nonce,
        tx.code_verifier,
        tx.provider,
        tx.issuer,
        tx.purpose,
        tx.return_path,
        tx.invitation_id,
        tx.initiating_session_id,
        tx.initiating_person_id;
END;
$fn$;

CREATE FUNCTION public.lookup_sign_in_identity(
    p_issuer text,
    p_subject text
)
RETURNS TABLE (
    identity_id uuid,
    person_id uuid,
    person_disabled boolean,
    has_entra_identity boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
BEGIN
    RETURN QUERY
    SELECT
        i.id,
        p.id,
        (p.disabled_at IS NOT NULL),
        EXISTS (
            SELECT 1
            FROM public.identities AS other
            WHERE other.person_id = p.id
              AND other.issuer ~ '^https://login\.microsoftonline\.com/[^/]+/v2\.0$'
        )
    FROM public.identities AS i
    JOIN public.people AS p ON p.id = i.person_id
    WHERE i.issuer = p_issuer
      AND i.subject = p_subject;
END;
$fn$;

CREATE FUNCTION public.create_session(
    p_token_hash bytea,
    p_person_id uuid,
    p_identity_id uuid,
    p_provider text,
    p_email text,
    p_display_name text DEFAULT NULL
)
RETURNS TABLE (
    session_id uuid,
    signed_in_at timestamptz,
    idle_expires_at timestamptz,
    absolute_expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_now timestamptz := now();
    v_idle timestamptz := v_now + interval '60 minutes';
    v_abs timestamptz := v_now + interval '10 hours';
    v_disabled_at timestamptz;
    v_session_id uuid;
BEGIN
    SELECT p.disabled_at INTO v_disabled_at
    FROM public.people AS p
    WHERE p.id = p_person_id
    FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'person not found' USING ERRCODE = 'P0002';
    END IF;
    IF v_disabled_at IS NOT NULL THEN
        -- Matched verbatim by `SessionService.create_session` -> `SessionRefusal`.
        RAISE EXCEPTION 'person is disabled' USING ERRCODE = 'P0001';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.identities AS i
        WHERE i.id = p_identity_id AND i.person_id = p_person_id
    ) THEN
        RAISE EXCEPTION 'identity does not belong to person' USING ERRCODE = '22023';
    END IF;

    IF p_provider = 'google' AND EXISTS (
        SELECT 1
        FROM public.identities AS other
        WHERE other.person_id = p_person_id
          AND other.issuer ~ '^https://login\.microsoftonline\.com/[^/]+/v2\.0$'
    ) THEN
        -- Matched verbatim by `SessionService.create_session` -> `SessionRefusal`.
        RAISE EXCEPTION 'entra sign-in required' USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.identities AS i
    SET email = p_email,
        last_sign_in_at = v_now,
        updated_at = v_now
    WHERE i.id = p_identity_id AND i.person_id = p_person_id;

    IF p_display_name IS NOT NULL AND btrim(p_display_name) <> '' THEN
        UPDATE public.people AS p
        SET display_name = btrim(p_display_name),
            updated_at = v_now
        WHERE p.id = p_person_id;
    END IF;

    INSERT INTO public.sessions (
        token_hash,
        person_id,
        identity_id,
        provider,
        signed_in_at,
        last_activity_at,
        idle_expires_at,
        absolute_expires_at,
        created_at
    )
    VALUES (
        p_token_hash,
        p_person_id,
        p_identity_id,
        p_provider,
        v_now,
        v_now,
        v_idle,
        v_abs,
        v_now
    )
    RETURNING id INTO v_session_id;

    RETURN QUERY SELECT v_session_id, v_now, v_idle, v_abs;
END;
$fn$;

CREATE FUNCTION public.lookup_session(p_token_hash bytea)
RETURNS TABLE (
    session_id uuid,
    person_id uuid,
    provider text,
    signed_in_at timestamptz,
    last_activity_at timestamptz,
    idle_expires_at timestamptz,
    absolute_expires_at timestamptz,
    needs_activity_touch boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_now timestamptz := now();
BEGIN
    IF p_token_hash IS NULL OR octet_length(p_token_hash) <> 32 THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        s.id,
        s.person_id,
        s.provider,
        s.signed_in_at,
        s.last_activity_at,
        s.idle_expires_at,
        s.absolute_expires_at,
        (v_now - s.last_activity_at >= interval '1 minute')
    FROM public.sessions AS s
    JOIN public.people AS p ON p.id = s.person_id
    WHERE s.token_hash = p_token_hash
      AND s.revoked_at IS NULL
      AND s.idle_expires_at > v_now
      AND s.absolute_expires_at > v_now
      AND p.disabled_at IS NULL;
END;
$fn$;

CREATE FUNCTION public.touch_session_activity(p_token_hash bytea)
RETURNS TABLE (
    last_activity_at timestamptz,
    idle_expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_now timestamptz := now();
BEGIN
    IF p_token_hash IS NULL OR octet_length(p_token_hash) <> 32 THEN
        RETURN;
    END IF;

    RETURN QUERY
    UPDATE public.sessions AS s
    SET last_activity_at = v_now,
        idle_expires_at = LEAST(v_now + interval '60 minutes', s.absolute_expires_at)
    WHERE s.token_hash = p_token_hash
      AND s.revoked_at IS NULL
      AND s.idle_expires_at > v_now
      AND s.absolute_expires_at > v_now
      AND v_now - s.last_activity_at >= interval '1 minute'
      AND EXISTS (
          SELECT 1 FROM public.people AS p
          WHERE p.id = s.person_id AND p.disabled_at IS NULL
      )
    RETURNING s.last_activity_at, s.idle_expires_at;
END;
$fn$;

CREATE FUNCTION public.extend_session(p_session_id uuid)
RETURNS TABLE (
    idle_expires_at timestamptz,
    absolute_expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_now timestamptz := now();
    v_person_id uuid := NULLIF(current_setting('app.person_id', true), '')::uuid;
BEGIN
    IF v_person_id IS NULL OR p_session_id IS NULL THEN
        RETURN;
    END IF;

    RETURN QUERY
    UPDATE public.sessions AS s
    SET last_activity_at = v_now,
        idle_expires_at = LEAST(v_now + interval '60 minutes', s.absolute_expires_at)
    WHERE s.id = p_session_id
      AND s.person_id = v_person_id
      AND s.revoked_at IS NULL
      AND s.idle_expires_at > v_now
      AND s.absolute_expires_at > v_now
      AND EXISTS (
          SELECT 1 FROM public.people AS p
          WHERE p.id = s.person_id AND p.disabled_at IS NULL
      )
    RETURNING s.idle_expires_at, s.absolute_expires_at;
END;
$fn$;

CREATE FUNCTION public.revoke_session(p_session_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_person_id uuid := NULLIF(current_setting('app.person_id', true), '')::uuid;
    v_revoked integer := 0;
BEGIN
    IF v_person_id IS NULL OR p_session_id IS NULL THEN
        RETURN false;
    END IF;

    UPDATE public.sessions AS s
    SET revoked_at = now()
    WHERE s.id = p_session_id
      AND s.person_id = v_person_id
      AND s.revoked_at IS NULL;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;
    RETURN v_revoked > 0;
END;
$fn$;

CREATE FUNCTION public.revoke_all_person_sessions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_person_id uuid := NULLIF(current_setting('app.person_id', true), '')::uuid;
    v_revoked integer := 0;
BEGIN
    IF v_person_id IS NULL THEN
        RETURN 0;
    END IF;

    UPDATE public.sessions AS s
    SET revoked_at = now()
    WHERE s.person_id = v_person_id
      AND s.revoked_at IS NULL;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;
    RETURN v_revoked;
END;
$fn$;

CREATE FUNCTION public.purge_expired_sign_in_transactions()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_deleted bigint := 0;
BEGIN
    DELETE FROM public.sign_in_transactions AS tx
    WHERE tx.expires_at < now() - interval '1 day';
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN v_deleted;
END;
$fn$;

CREATE FUNCTION public.purge_ended_sessions()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_deleted bigint := 0;
BEGIN
    DELETE FROM public.sessions AS s
    WHERE LEAST(
        COALESCE(s.revoked_at, s.absolute_expires_at),
        s.idle_expires_at,
        s.absolute_expires_at
    ) < now() - interval '30 days'
      AND NOT EXISTS (
          SELECT 1
          FROM public.sign_in_transactions AS tx
          WHERE tx.initiating_session_id = s.id
      );
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN v_deleted;
END;
$fn$;
