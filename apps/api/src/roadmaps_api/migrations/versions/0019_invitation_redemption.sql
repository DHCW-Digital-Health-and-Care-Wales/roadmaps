CREATE FUNCTION public.create_sign_in_transaction(
    p_state_hash bytea,
    p_cookie_token_hash bytea,
    p_nonce text,
    p_code_verifier text,
    p_provider text,
    p_issuer text,
    p_purpose text,
    p_return_path text,
    -- Keep this slot for the previous API's positional call. Only the definer binds an id.
    p_invitation_id uuid DEFAULT NULL,
    p_initiating_session_id uuid DEFAULT NULL,
    p_initiating_person_id uuid DEFAULT NULL,
    p_ttl_seconds integer DEFAULT 600,
    p_invitation_token_hash bytea DEFAULT NULL
)
RETURNS TABLE (transaction_id uuid, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_invitation_id uuid;
BEGIN
    IF p_invitation_id IS NOT NULL THEN
        RAISE EXCEPTION 'caller cannot bind an invitation' USING ERRCODE = '22023';
    END IF;
    IF p_ttl_seconds IS NULL OR p_ttl_seconds < 1 OR p_ttl_seconds > 600 THEN
        RAISE EXCEPTION 'invalid transaction ttl' USING ERRCODE = '22023';
    END IF;

    IF p_purpose = 'redeem' THEN
        -- The same valid-pending test as preview, including the tenant and role joins.
        SELECT i.id INTO v_invitation_id
        FROM public.invitations AS i
        JOIN LATERAL public.lookup_invitation(i.token_hash) AS pending
            ON pending.provider = p_provider
        WHERE i.token_hash = p_invitation_token_hash;
        IF NOT FOUND THEN
            RETURN;
        END IF;
    ELSIF p_purpose IS DISTINCT FROM 'sign-in' OR p_invitation_token_hash IS NOT NULL THEN
        RAISE EXCEPTION 'unsupported transaction purpose' USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    INSERT INTO public.sign_in_transactions AS tx (
        state_hash, cookie_token_hash, nonce, code_verifier, provider, issuer,
        purpose, return_path, invitation_id, initiating_session_id, initiating_person_id,
        created_at, expires_at
    ) VALUES (
        p_state_hash, p_cookie_token_hash, p_nonce, p_code_verifier, p_provider, p_issuer,
        p_purpose, p_return_path, v_invitation_id, p_initiating_session_id, p_initiating_person_id,
        now(), now() + make_interval(secs => p_ttl_seconds)
    )
    RETURNING tx.id, tx.expires_at;
END;
$fn$;

CREATE FUNCTION public.redeem_invitation(
    p_transaction_id uuid,
    p_provider text,
    p_issuer text,
    p_subject text,
    p_email text,
    p_display_name text,
    p_session_token_hash bytea
)
RETURNS TABLE (
    person_id uuid,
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
    v_invitation_id uuid;
    v_tenant_id uuid;
    v_person_id uuid;
    v_identity_id uuid;
    v_new_person boolean;
    v_change_set_id uuid;
    v_invitation record;
    v_identity record;
BEGIN
    -- Read the binding without taking a lock. The callback consumed state before
    -- exchanging the code. A refusal here rolls back only the redemption transaction.
    SELECT i.id, i.tenant_id INTO v_invitation_id, v_tenant_id
    FROM public.sign_in_transactions AS tx
    JOIN public.invitations AS i ON i.id = tx.invitation_id
    WHERE tx.id = p_transaction_id
      AND tx.purpose = 'redeem'
      AND tx.consumed_at IS NOT NULL
      AND tx.consumed_at >= now() - interval '5 minutes'
      AND tx.provider = p_provider
      AND tx.issuer = p_issuer;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'invitation unavailable';
    END IF;

    -- One new identity may be accepting offers from two tenants at once. Resolve
    -- the actor before opening either change set, whose actor FK needs that person.
    PERFORM pg_advisory_xact_lock(hashtext(p_issuer), hashtext(p_subject));
    SELECT i.id, i.person_id INTO v_identity_id, v_person_id
    FROM public.identities AS i
    WHERE i.issuer = p_issuer AND i.subject = p_subject;
    v_new_person := NOT FOUND;
    IF v_new_person THEN
        INSERT INTO public.people (display_name)
        VALUES (coalesce(nullif(btrim(p_display_name), ''), 'Invited member'))
        RETURNING id INTO v_person_id;

        INSERT INTO public.identities (person_id, issuer, subject, email, last_sign_in_at)
        VALUES (v_person_id, p_issuer, p_subject, p_email, now())
        RETURNING id INTO v_identity_id;
    END IF;

    -- Revoke and reissue take the access lock before the invitation row too.
    SELECT cs.change_set_id INTO v_change_set_id
    FROM public.open_access_change_set_internal(
        v_tenant_id, 'access_change', 'person', v_person_id, NULL,
        'redeem:' || uuidv7()::text, sha256(uuid_send(v_invitation_id))
    ) AS cs;

    SELECT i.token_hash, i.email, i.role_id INTO v_invitation
    FROM public.invitations AS i
    WHERE i.id = v_invitation_id
    FOR UPDATE;
    IF NOT EXISTS (
        SELECT 1 FROM public.lookup_invitation(v_invitation.token_hash) AS pending
        WHERE pending.provider = p_provider
    ) THEN
        RAISE EXCEPTION 'invitation unavailable';
    END IF;

    -- Re-read person rules after waiting for access. Only a genuinely redeemable
    -- invitation can give a distinct email mismatch (STY-110 D10).
    SELECT l.person_disabled, l.has_entra_identity INTO v_identity
    FROM public.lookup_sign_in_identity(p_issuer, p_subject) AS l;
    IF v_identity.person_disabled THEN
        RAISE EXCEPTION 'person is disabled';
    END IF;
    IF p_provider = 'google' AND v_identity.has_entra_identity THEN
        RAISE EXCEPTION 'entra sign-in required';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.memberships AS m
        WHERE m.tenant_id = v_tenant_id AND m.person_id = v_person_id AND m.ended_at IS NULL
    ) THEN
        RAISE EXCEPTION 'invitation unavailable';
    END IF;
    -- In UTF-8 only ASCII takes exactly one byte per character. C fixes the case
    -- mapping and comparison independently of the database's locale.
    IF octet_length(p_email) <> length(p_email)
       OR lower(p_email COLLATE "C") IS DISTINCT FROM lower(v_invitation.email COLLATE "C")
    THEN
        RAISE EXCEPTION 'invitation email mismatch';
    END IF;

    UPDATE public.invitations
    SET redeemed_at = now(), redeemed_by_person_id = v_person_id, updated_at = now()
    WHERE id = v_invitation_id;
    INSERT INTO public.memberships (tenant_id, person_id, role_id)
    VALUES (v_tenant_id, v_person_id, v_invitation.role_id);
    PERFORM public.sign_off_access_change_set_internal(v_tenant_id, v_change_set_id);

    IF v_new_person THEN
        INSERT INTO public.platform_audit_log (
            action, actor_kind, actor_person_id, target_type, target_id, details
        ) VALUES (
            'person.created', 'person', v_person_id, 'person', v_person_id,
            jsonb_build_object('invitation_id', v_invitation_id,
                               'tenant_id', v_tenant_id, 'provider', p_provider)
        );
    END IF;

    RETURN QUERY
    SELECT v_person_id, s.session_id, s.signed_in_at, s.idle_expires_at, s.absolute_expires_at
    FROM public.create_session(
        p_session_token_hash, v_person_id, v_identity_id, p_provider, p_email, p_display_name
    ) AS s;
END;
$fn$;
