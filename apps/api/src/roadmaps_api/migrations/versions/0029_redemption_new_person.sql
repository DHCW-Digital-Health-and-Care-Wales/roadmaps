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
    absolute_expires_at timestamptz,
    new_person boolean,
    tenant_id uuid,
    invitation_id uuid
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
    v_pending record;
    v_identity record;
    v_promotes_member boolean;
    v_is_member boolean;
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
    SELECT pending.invited_by_kind, pending.role_system_key INTO v_pending
    FROM public.lookup_invitation(v_invitation.token_hash) AS pending
    WHERE pending.provider = p_provider;
    IF NOT FOUND THEN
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

    -- Only a platform-issued Admin invitation promotes an active member, once their
    -- email matches (STY-104 D10). Any other invitation refuses an active member before
    -- comparing the email.
    v_promotes_member := v_pending.invited_by_kind = 'platform_job'
        AND v_pending.role_system_key = 'admin';
    v_is_member := EXISTS (
        SELECT 1 FROM public.memberships AS m
        WHERE m.tenant_id = v_tenant_id AND m.person_id = v_person_id AND m.ended_at IS NULL
    );
    -- IS NOT TRUE, never NOT: a custom role's system_key is NULL, so the flag can be NULL.
    IF v_is_member AND v_promotes_member IS NOT TRUE THEN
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
    IF v_is_member THEN
        -- Memberships before assignments, as every access writer locks them (ADR-015).
        -- The person's scratches stay: an Admin can edit every roadmap.
        UPDATE public.memberships AS m
        SET role_id = v_invitation.role_id, updated_at = now()
        WHERE m.tenant_id = v_tenant_id
          AND m.person_id = v_person_id
          AND m.ended_at IS NULL
          AND m.role_id <> v_invitation.role_id;
        UPDATE public.roadmap_assignments AS a
        SET ended_at = now(), updated_at = now()
        WHERE a.tenant_id = v_tenant_id
          AND a.person_id = v_person_id
          AND a.ended_at IS NULL;
    ELSE
        INSERT INTO public.memberships (tenant_id, person_id, role_id)
        VALUES (v_tenant_id, v_person_id, v_invitation.role_id);
    END IF;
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
    SELECT v_person_id, s.session_id, s.signed_in_at, s.idle_expires_at, s.absolute_expires_at,
           v_new_person, v_tenant_id, v_invitation_id
    FROM public.create_session(
        p_session_token_hash, v_person_id, v_identity_id, p_provider, p_email, p_display_name
    ) AS s;
END;
$fn$;
