-- Each routine names why it refuses in `refusal`, having written nothing or left its
-- access change set unsigned, which no commit admits: its caller rolls back.

CREATE FUNCTION public.invite_admin(
    p_execution_id text,
    p_slug text,
    p_email text,
    p_provider text,
    p_token_hash bytea,
    p_request_hash bytea,
    p_reason text
)
RETURNS TABLE (refusal text, tenant_id uuid, invitation_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_tenant_id uuid;
    v_invitation_id uuid := uuidv7();
    v_change_set_id uuid;
BEGIN
    -- An execution applies once: its link was handed over (STY-104 D15).
    IF EXISTS (
        SELECT 1 FROM public.platform_audit_log AS a
        WHERE a.action = 'invitation.issued' AND a.actor_ref = p_execution_id
    ) THEN
        RETURN QUERY SELECT 'execution.already_applied', NULL::uuid, NULL::uuid;
        RETURN;
    END IF;
    SELECT t.id INTO v_tenant_id FROM public.tenants AS t WHERE t.slug = p_slug;
    IF NOT FOUND THEN
        RETURN QUERY SELECT 'tenant.not_found', NULL::uuid, NULL::uuid;
        RETURN;
    END IF;

    -- Every invitation writer takes this lock, so what is read below holds until commit.
    SELECT cs.change_set_id INTO v_change_set_id
    FROM public.open_access_change_set_internal(
        v_tenant_id, 'access_change', 'platform_job', NULL, p_execution_id,
        'invite-admin:' || p_execution_id, p_request_hash
    ) AS cs;

    -- The one valid-pending test in SQL, whoever issued the invitation (STY-104 D6, D15).
    IF EXISTS (
        SELECT 1
        FROM public.invitations AS i
        CROSS JOIN LATERAL public.lookup_invitation(i.token_hash)
        WHERE i.tenant_id = v_tenant_id AND lower(i.email COLLATE "C") = p_email
    ) THEN
        RETURN QUERY SELECT 'invitation.already_pending', NULL::uuid, NULL::uuid;
        RETURN;
    END IF;
    -- Any still open is a person's who may no longer invite: revoked, so it cannot revive
    -- if they regain the right. `now()` may precede one made while the lock was awaited.
    UPDATE public.invitations AS i
    SET revoked_at = clock_timestamp(),
        revoked_by_kind = 'platform_job',
        revoked_by_platform_execution_id = p_execution_id,
        updated_at = clock_timestamp()
    WHERE i.tenant_id = v_tenant_id
      AND lower(i.email COLLATE "C") = p_email
      AND i.revoked_at IS NULL
      AND i.redeemed_at IS NULL
      AND i.expires_at > now();

    INSERT INTO public.invitations (
        id, tenant_id, email, provider, role_id, token_hash,
        invited_by_kind, issued_by_platform_execution_id, expires_at
    )
    VALUES (
        v_invitation_id, v_tenant_id, p_email, p_provider,
        (SELECT r.id FROM public.roles AS r
         WHERE r.tenant_id = v_tenant_id AND r.system_key = 'admin'),
        p_token_hash, 'platform_job', p_execution_id, now() + interval '7 days'
    );
    PERFORM public.sign_off_access_change_set_internal(v_tenant_id, v_change_set_id);

    -- Never the email: these rows are never purged (STY-104 D12).
    INSERT INTO public.platform_audit_log (
        action, actor_kind, actor_ref, target_type, target_id, reason, details
    ) VALUES (
        'invitation.issued', 'platform_job', p_execution_id, 'invitation', v_invitation_id,
        p_reason,
        jsonb_build_object('tenant_id', v_tenant_id, 'tenant_slug', p_slug,
                           'invitation_id', v_invitation_id, 'provider', p_provider)
    );

    RETURN QUERY SELECT NULL::text, v_tenant_id, v_invitation_id;
END;
$fn$;

CREATE FUNCTION public.revoke_invitation(
    p_execution_id text,
    p_slug text,
    p_invitation_id uuid,
    p_email text,
    p_request_hash bytea,
    p_reason text
)
RETURNS TABLE (refusal text, tenant_id uuid, invitation_ids uuid[])
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_tenant_id uuid;
    v_change_set_id uuid;
    v_invitation_ids uuid[];
BEGIN
    IF num_nonnulls(p_invitation_id, p_email) <> 1 THEN
        RAISE EXCEPTION 'either an invitation or an email is required' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.platform_audit_log AS a
        WHERE a.action = 'invitation.revoked' AND a.actor_ref = p_execution_id
    ) THEN
        RETURN QUERY SELECT 'execution.already_applied', NULL::uuid, NULL::uuid[];
        RETURN;
    END IF;
    SELECT t.id INTO v_tenant_id FROM public.tenants AS t WHERE t.slug = p_slug;
    IF NOT FOUND THEN
        RETURN QUERY SELECT 'tenant.not_found', NULL::uuid, NULL::uuid[];
        RETURN;
    END IF;

    -- A redemption takes this lock too, so an invitation is redeemed or revoked, never both.
    SELECT cs.change_set_id INTO v_change_set_id
    FROM public.open_access_change_set_internal(
        v_tenant_id, 'access_change', 'platform_job', NULL, p_execution_id,
        'revoke-invitation:' || p_execution_id, p_request_hash
    ) AS cs;

    -- Open whoever issued it, and whether or not they still may (STY-104 D11). `now()` may
    -- precede one made while the lock was awaited.
    WITH revoked AS (
        UPDATE public.invitations AS i
        SET revoked_at = clock_timestamp(),
            revoked_by_kind = 'platform_job',
            revoked_by_platform_execution_id = p_execution_id,
            updated_at = clock_timestamp()
        WHERE i.tenant_id = v_tenant_id
          AND (i.id = p_invitation_id OR lower(i.email COLLATE "C") = p_email)
          AND i.revoked_at IS NULL
          AND i.redeemed_at IS NULL
          AND i.expires_at > now()
        RETURNING i.id, i.provider
    ),
    -- One row for each, never the email: these rows are never purged (STY-104 D12).
    audited AS (
        INSERT INTO public.platform_audit_log (
            action, actor_kind, actor_ref, target_type, target_id, reason, details
        )
        SELECT 'invitation.revoked', 'platform_job', p_execution_id, 'invitation', r.id,
               p_reason,
               jsonb_build_object('tenant_id', v_tenant_id, 'tenant_slug', p_slug,
                                  'invitation_id', r.id, 'provider', r.provider)
        FROM revoked AS r
    )
    SELECT array_agg(r.id ORDER BY r.id) INTO v_invitation_ids FROM revoked AS r;
    IF v_invitation_ids IS NULL THEN
        RETURN QUERY SELECT 'invitation.none_open', NULL::uuid, NULL::uuid[];
        RETURN;
    END IF;
    PERFORM public.sign_off_access_change_set_internal(v_tenant_id, v_change_set_id);

    RETURN QUERY SELECT NULL::text, v_tenant_id, v_invitation_ids;
END;
$fn$;
