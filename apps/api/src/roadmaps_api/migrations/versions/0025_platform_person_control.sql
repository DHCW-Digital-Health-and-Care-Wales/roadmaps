-- Replaces `0024_platform_invitations`' routine, adding the choice by inviter, last and
-- defaulted, so `invite_admin` and `revoke_invitation` call it unchanged.
--
-- Revokes the tenant's open invitations with this ID, to this email or by this person, as
-- a platform job, and records each. Open is unrevoked, unredeemed and unexpired, whoever
-- issued it and whether or not they still may (STY-104 D11). Its caller holds the access
-- change set.
CREATE FUNCTION public.revoke_open_invitations_internal(
    p_execution_id text,
    p_tenant_id uuid,
    p_slug text,
    p_invitation_id uuid,
    p_email text,
    p_reason text,
    p_inviter_id uuid DEFAULT NULL
)
RETURNS uuid[]
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
    WITH revoked AS (
        UPDATE public.invitations AS i
        -- `now()` may precede an invitation made while the access lock was awaited.
        SET revoked_at = clock_timestamp(),
            revoked_by_kind = 'platform_job',
            revoked_by_platform_execution_id = p_execution_id,
            updated_at = clock_timestamp()
        WHERE i.tenant_id = p_tenant_id
          AND (
              i.id = p_invitation_id
              OR lower(i.email COLLATE "C") = p_email
              OR i.invited_by_person_id = p_inviter_id
          )
          AND i.revoked_at IS NULL
          AND i.redeemed_at IS NULL
          AND i.expires_at > now()
        RETURNING i.id, i.provider
    ),
    -- Never the email: these rows are never purged (STY-104 D12).
    audited AS (
        INSERT INTO public.platform_audit_log (
            action, actor_kind, actor_ref, target_type, target_id, reason, details
        )
        SELECT 'invitation.revoked', 'platform_job', p_execution_id, 'invitation', r.id,
               p_reason,
               jsonb_build_object('tenant_id', p_tenant_id, 'tenant_slug', p_slug,
                                  'invitation_id', r.id, 'provider', r.provider)
        FROM revoked AS r
    )
    SELECT coalesce(array_agg(r.id ORDER BY r.id), '{}') FROM revoked AS r;
$fn$;

-- The provider an identity's issuer is, as `services/me.py`'s `provider_for_issuer` says;
-- NULL for any other.
CREATE FUNCTION public.identity_provider_internal(p_issuer text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
    SELECT CASE
        WHEN p_issuer = 'https://accounts.google.com' THEN 'google'
        WHEN p_issuer = 'http://127.0.0.1/local-mock-oidc' THEN 'local_mock'
        WHEN p_issuer ~ '^https://login\.microsoftonline\.com/[^/]+/v2\.0$' THEN 'entra'
    END;
$fn$;

-- The person with this ID, or every current or former member of the tenant with this email
-- at a provider, or `tenant.not_found`.
CREATE FUNCTION public.find_people_internal(p_person_id uuid, p_slug text, p_email text)
RETURNS TABLE (refusal text, tenant_id uuid, person_ids uuid[])
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_tenant_id uuid;
BEGIN
    IF (p_person_id IS NULL) = (p_slug IS NULL) OR (p_slug IS NULL) <> (p_email IS NULL) THEN
        RAISE EXCEPTION 'either a person or a tenant and an email is required'
            USING ERRCODE = '22023';
    END IF;
    IF p_person_id IS NOT NULL THEN
        RETURN QUERY SELECT NULL::text, NULL::uuid,
            ARRAY(SELECT p.id FROM public.people AS p WHERE p.id = p_person_id);
        RETURN;
    END IF;
    SELECT t.id INTO v_tenant_id FROM public.tenants AS t WHERE t.slug = p_slug;
    IF NOT FOUND THEN
        RETURN QUERY SELECT 'tenant.not_found', NULL::uuid, NULL::uuid[];
        RETURN;
    END IF;
    RETURN QUERY SELECT NULL::text, v_tenant_id, ARRAY(
        SELECT DISTINCT i.person_id
        FROM public.identities AS i
        JOIN public.memberships AS m ON m.person_id = i.person_id
        WHERE m.tenant_id = v_tenant_id AND lower(i.email COLLATE "C") = p_email
        ORDER BY i.person_id
    );
END;
$fn$;

-- The one person a command changes, or in `refusal` why it changes nobody. The commands
-- below refuse the same way, before they write anything. It holds the execution's lock to
-- the transaction's end, so it comes before any other lock.
CREATE FUNCTION public.find_person_to_change_internal(
    p_action text, p_execution_id text, p_person_id uuid, p_slug text, p_email text
)
RETURNS TABLE (refusal text, person_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_found record;
BEGIN
    -- An execution applies once, so a late repeat undoes no later command (STY-104 D15). Its
    -- runs take turns, whoever each finds.
    PERFORM pg_advisory_xact_lock(hashtext(p_action), hashtext(p_execution_id));
    IF EXISTS (
        SELECT 1 FROM public.platform_audit_log AS a
        WHERE a.action = p_action AND a.actor_ref = p_execution_id
    ) THEN
        RETURN QUERY SELECT 'execution.already_applied', NULL::uuid;
        RETURN;
    END IF;
    SELECT * INTO v_found FROM public.find_people_internal(p_person_id, p_slug, p_email);
    RETURN QUERY SELECT
        CASE
            WHEN v_found.refusal IS NOT NULL THEN v_found.refusal
            WHEN cardinality(v_found.person_ids) = 0 THEN 'person.not_found'
            WHEN cardinality(v_found.person_ids) > 1 THEN 'person.ambiguous'
        END,
        v_found.person_ids[1];
END;
$fn$;

-- Locks the person `find_person_to_change_internal` found, as `create_session` does, and
-- finds them again, since a sign-in may have changed their email while the lock was awaited.
-- Returns why the command changes nobody after all.
CREATE FUNCTION public.lock_person_to_change_internal(
    p_found_id uuid,
    p_action text,
    p_execution_id text,
    p_person_id uuid,
    p_slug text,
    p_email text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_again record;
BEGIN
    -- The person's own writes in progress do not hold it up.
    PERFORM 1 FROM public.people AS p WHERE p.id = p_found_id FOR NO KEY UPDATE;
    SELECT * INTO v_again FROM public.find_person_to_change_internal(
        p_action, p_execution_id, p_person_id, p_slug, p_email
    );
    RETURN CASE
        WHEN v_again.refusal IS NOT NULL THEN v_again.refusal
        WHEN v_again.person_id <> p_found_id THEN 'person.access_changed'
    END;
END;
$fn$;

-- The tenants the person has an open invitation from.
CREATE FUNCTION public.person_inviting_tenants_internal(p_person_id uuid)
RETURNS uuid[]
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
    SELECT ARRAY(
        SELECT DISTINCT i.tenant_id FROM public.invitations AS i
        WHERE i.invited_by_person_id = p_person_id
          AND i.revoked_at IS NULL
          AND i.redeemed_at IS NULL
          AND i.expires_at > now()
    );
$fn$;

-- The tenants whose access disabling the person changes: each they are an active member
-- of, or have an open invitation from.
CREATE FUNCTION public.person_access_tenants_internal(p_person_id uuid)
RETURNS uuid[]
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
    SELECT ARRAY(
        SELECT m.tenant_id FROM public.memberships AS m
        WHERE m.person_id = p_person_id AND m.ended_at IS NULL
        UNION
        SELECT unnest(public.person_inviting_tenants_internal(p_person_id))
    );
$fn$;

-- Its caller commits the audit row before it hands `people` to anyone (STY-259 D5). The
-- definer may not read an identity's subject.
CREATE FUNCTION public.lookup_person(
    p_execution_id text, p_person_id uuid, p_slug text, p_email text, p_reason text
)
RETURNS TABLE (refusal text, people jsonb)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_found record;
BEGIN
    SELECT * INTO v_found FROM public.find_people_internal(p_person_id, p_slug, p_email);
    IF v_found.refusal IS NOT NULL THEN
        RETURN QUERY SELECT v_found.refusal, NULL::jsonb;
        RETURN;
    END IF;

    -- Finding nobody is recorded too. Never the email: these rows are never purged (D6).
    INSERT INTO public.platform_audit_log (
        action, actor_kind, actor_ref, target_type, target_id, reason, details
    ) VALUES (
        'person.looked_up', 'platform_job', p_execution_id,
        CASE WHEN p_person_id IS NULL THEN 'tenant' ELSE 'person' END,
        coalesce(p_person_id, v_found.tenant_id), p_reason,
        jsonb_build_object('found', cardinality(v_found.person_ids) > 0,
                           'matched_person_ids', to_jsonb(v_found.person_ids))
        || CASE WHEN p_person_id IS NULL
           THEN jsonb_build_object('tenant_id', v_found.tenant_id, 'tenant_slug', p_slug)
           ELSE '{}' END
    );

    RETURN QUERY
    SELECT NULL::text, coalesce(jsonb_agg(jsonb_build_object(
        'personId', p.id,
        'displayName', p.display_name,
        'disabledAt', p.disabled_at,
        'identities', (
            SELECT coalesce(jsonb_agg(jsonb_build_object(
                'provider', public.identity_provider_internal(i.issuer),
                'email', i.email,
                'linkedAt', i.linked_at,
                'lastSignInAt', i.last_sign_in_at
            ) ORDER BY i.linked_at, i.id), '[]')
            FROM public.identities AS i
            WHERE i.person_id = p.id
        ),
        'memberships', (
            SELECT coalesce(jsonb_agg(jsonb_build_object(
                'tenantSlug', t.slug,
                'roleName', r.name,
                'roleSystemKey', r.system_key,
                'createdAt', m.created_at,
                'endedAt', m.ended_at
            ) ORDER BY t.slug, m.created_at, m.id), '[]')
            FROM public.memberships AS m
            JOIN public.tenants AS t ON t.id = m.tenant_id
            JOIN public.roles AS r ON r.tenant_id = m.tenant_id AND r.id = m.role_id
            WHERE m.person_id = p.id
        )
    ) ORDER BY p.id), '[]')
    FROM public.people AS p
    WHERE p.id = ANY (v_found.person_ids);
END;
$fn$;

CREATE FUNCTION public.disable_person(
    p_execution_id text,
    p_person_id uuid,
    p_slug text,
    p_email text,
    p_request_hash bytea,
    p_reason text
)
RETURNS TABLE (
    refusal text, person_id uuid, revoked_session_count bigint, revoked_invitation_ids uuid[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_refusal text;
    v_person_id uuid;
    v_tenant_ids uuid[];
    v_already_disabled boolean;
    v_session_count bigint;
    v_tenant record;
    v_change_set_id uuid;
    v_invitation_ids uuid[] := ARRAY[]::uuid[];
BEGIN
    SELECT f.refusal, f.person_id INTO v_refusal, v_person_id
    FROM public.find_person_to_change_internal(
        'person.disabled', p_execution_id, p_person_id, p_slug, p_email
    ) AS f;
    IF v_refusal IS NOT NULL THEN
        RETURN QUERY SELECT v_refusal, NULL::uuid, NULL::bigint, NULL::uuid[];
        RETURN;
    END IF;

    -- Access locks before the person, as `redeem_invitation` takes them, and in one order.
    -- An access write queued behind one of these reads its caller again once it holds it.
    v_tenant_ids := public.person_access_tenants_internal(v_person_id);
    PERFORM 1
    FROM public.tenant_scopes AS ts
    WHERE ts.scope = 'access' AND ts.tenant_id = ANY (v_tenant_ids)
    ORDER BY ts.tenant_id
    FOR UPDATE;
    -- From here a sign-in waits, and then finds them disabled.
    v_refusal := public.lock_person_to_change_internal(
        v_person_id, 'person.disabled', p_execution_id, p_person_id, p_slug, p_email
    );
    -- Joining another tenant locks the person as well, so from here they can join none.
    IF v_refusal IS NULL
        AND NOT public.person_access_tenants_internal(v_person_id) <@ v_tenant_ids
    THEN
        v_refusal := 'person.access_changed';
    END IF;
    IF v_refusal IS NOT NULL THEN
        RETURN QUERY SELECT v_refusal, NULL::uuid, NULL::bigint, NULL::uuid[];
        RETURN;
    END IF;

    UPDATE public.people AS p
    SET disabled_at = clock_timestamp(), updated_at = clock_timestamp()
    WHERE p.id = v_person_id AND p.disabled_at IS NULL;
    v_already_disabled := NOT FOUND;

    -- `now()` may precede a session made while the locks were awaited.
    UPDATE public.sessions AS s
    SET revoked_at = clock_timestamp()
    WHERE s.person_id = v_person_id AND s.revoked_at IS NULL;
    GET DIAGNOSTICS v_session_count = ROW_COUNT;

    FOR v_tenant IN
        SELECT t.id, t.slug
        FROM public.tenants AS t
        WHERE t.id = ANY (public.person_inviting_tenants_internal(v_person_id))
        ORDER BY t.id
    LOOP
        SELECT cs.change_set_id INTO v_change_set_id
        FROM public.open_access_change_set_internal(
            v_tenant.id, 'access_change', 'platform_job', NULL, p_execution_id,
            'disable-person:' || p_execution_id, p_request_hash
        ) AS cs;
        v_invitation_ids := v_invitation_ids || public.revoke_open_invitations_internal(
            p_execution_id, v_tenant.id, v_tenant.slug, NULL, NULL, p_reason, v_person_id
        );
        PERFORM public.sign_off_access_change_set_internal(v_tenant.id, v_change_set_id);
    END LOOP;

    INSERT INTO public.platform_audit_log (
        action, actor_kind, actor_ref, target_type, target_id, reason, details
    ) VALUES (
        'person.disabled', 'platform_job', p_execution_id, 'person', v_person_id, p_reason,
        jsonb_build_object('already_disabled', v_already_disabled,
                           'revoked_session_count', v_session_count,
                           'revoked_invitation_ids', to_jsonb(v_invitation_ids))
    );

    RETURN QUERY SELECT NULL::text, v_person_id, v_session_count, v_invitation_ids;
END;
$fn$;

CREATE FUNCTION public.enable_person(
    p_execution_id text, p_person_id uuid, p_slug text, p_email text, p_reason text
)
RETURNS TABLE (refusal text, person_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_refusal text;
    v_person_id uuid;
    v_already_enabled boolean;
BEGIN
    SELECT f.refusal, f.person_id INTO v_refusal, v_person_id
    FROM public.find_person_to_change_internal(
        'person.enabled', p_execution_id, p_person_id, p_slug, p_email
    ) AS f;
    IF v_refusal IS NULL THEN
        v_refusal := public.lock_person_to_change_internal(
            v_person_id, 'person.enabled', p_execution_id, p_person_id, p_slug, p_email
        );
    END IF;
    IF v_refusal IS NOT NULL THEN
        RETURN QUERY SELECT v_refusal, NULL::uuid;
        RETURN;
    END IF;

    UPDATE public.people AS p
    SET disabled_at = NULL, updated_at = clock_timestamp()
    WHERE p.id = v_person_id AND p.disabled_at IS NOT NULL;
    v_already_enabled := NOT FOUND;

    INSERT INTO public.platform_audit_log (
        action, actor_kind, actor_ref, target_type, target_id, reason, details
    ) VALUES (
        'person.enabled', 'platform_job', p_execution_id, 'person', v_person_id, p_reason,
        jsonb_build_object('already_enabled', v_already_enabled)
    );

    RETURN QUERY SELECT NULL::text, v_person_id;
END;
$fn$;

CREATE FUNCTION public.remove_identity(
    p_execution_id text,
    p_person_id uuid,
    p_slug text,
    p_email text,
    p_provider text,
    p_reason text
)
RETURNS TABLE (
    refusal text, person_id uuid, identity_id uuid, revoked_session_ids uuid[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_refusal text;
    v_person_id uuid;
    v_identity_ids uuid[];
    v_session_ids uuid[];
BEGIN
    SELECT f.refusal, f.person_id INTO v_refusal, v_person_id
    FROM public.find_person_to_change_internal(
        'identity.removed', p_execution_id, p_person_id, p_slug, p_email
    ) AS f;
    IF v_refusal IS NULL THEN
        -- From here no session starts with the identity.
        v_refusal := public.lock_person_to_change_internal(
            v_person_id, 'identity.removed', p_execution_id, p_person_id, p_slug, p_email
        );
    END IF;
    IF v_refusal IS NOT NULL THEN
        RETURN QUERY SELECT v_refusal, NULL::uuid, NULL::uuid, NULL::uuid[];
        RETURN;
    END IF;

    v_identity_ids := ARRAY(
        SELECT i.id FROM public.identities AS i
        WHERE i.person_id = v_person_id
          AND public.identity_provider_internal(i.issuer) = p_provider
    );
    v_refusal := CASE
        WHEN cardinality(v_identity_ids) = 0 THEN 'identity.not_found'
        WHEN cardinality(v_identity_ids) > 1 THEN 'identity.ambiguous'
        WHEN NOT EXISTS (
            SELECT 1 FROM public.identities AS other
            WHERE other.person_id = v_person_id AND other.id <> v_identity_ids[1]
        ) THEN 'identity.sole_remaining'
    END;
    IF v_refusal IS NOT NULL THEN
        RETURN QUERY SELECT v_refusal, NULL::uuid, NULL::uuid, NULL::uuid[];
        RETURN;
    END IF;

    -- Before the delete, which clears `identity_id` on revoked sessions alone.
    WITH revoked AS (
        UPDATE public.sessions AS s
        SET revoked_at = clock_timestamp()
        WHERE s.person_id = v_person_id
          AND s.identity_id = v_identity_ids[1]
          AND s.revoked_at IS NULL
        RETURNING s.id
    )
    SELECT coalesce(array_agg(r.id ORDER BY r.id), '{}') INTO v_session_ids FROM revoked AS r;

    INSERT INTO public.platform_audit_log (
        action, actor_kind, actor_ref, target_type, target_id, reason, details
    ) VALUES (
        'identity.removed', 'platform_job', p_execution_id, 'identity', v_identity_ids[1],
        p_reason,
        jsonb_build_object('person_id', v_person_id, 'provider', p_provider,
                           'issuer', (SELECT i.issuer FROM public.identities AS i
                                      WHERE i.id = v_identity_ids[1]),
                           'session_ids', to_jsonb(v_session_ids))
    );
    DELETE FROM public.identities AS i WHERE i.id = v_identity_ids[1];

    RETURN QUERY SELECT NULL::text, v_person_id, v_identity_ids[1], v_session_ids;
END;
$fn$;
