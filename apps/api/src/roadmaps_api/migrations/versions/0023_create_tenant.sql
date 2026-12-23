CREATE FUNCTION public.create_tenant(
    p_execution_id text,
    p_slug text,
    p_name_en text,
    p_name_cy text,
    p_roles jsonb,
    p_email text,
    p_provider text,
    p_token_hash bytea,
    p_request_hash bytea,
    p_reason text
)
RETURNS TABLE (tenant_id uuid, invitation_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_tenant_id uuid := uuidv7();
    v_invitation_id uuid := uuidv7();
    v_admin_role_id uuid;
    v_role_id uuid;
    v_role record;
    v_change_set_id uuid;
BEGIN
    -- The three shipped roles exactly, never one this routine would leave out. Their names
    -- and permissions are the caller's, from the code's catalogue, unchecked here
    -- (STY-104 D15).
    IF p_roles IS NULL
        OR jsonb_typeof(p_roles) <> 'object'
        OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(p_roles) AS k)
            IS DISTINCT FROM ARRAY['admin', 'product_lead', 'viewer']
    THEN
        RAISE EXCEPTION 'the shipped roles are required' USING ERRCODE = '22023';
    END IF;

    -- No row: this execution has already created its tenant, so its link was handed over.
    IF EXISTS (
        SELECT 1 FROM public.platform_audit_log AS a
        WHERE a.action = 'tenant.created' AND a.actor_ref = p_execution_id
    ) THEN
        RETURN;
    END IF;

    -- Its slug's unique index refuses a duplicate, and waits for one being created.
    INSERT INTO public.tenants (id, slug, name_en, name_cy)
    VALUES (v_tenant_id, p_slug, p_name_en, p_name_cy);
    INSERT INTO public.tenant_scopes (tenant_id, scope)
    VALUES (v_tenant_id, 'access'), (v_tenant_id, 'lists');

    SELECT cs.change_set_id INTO v_change_set_id
    FROM public.open_access_change_set_internal(
        v_tenant_id, 'access_change', 'platform_job', NULL, p_execution_id,
        'create-tenant:' || p_execution_id, p_request_hash
    ) AS cs;

    FOR v_role IN SELECT r.key, r.value FROM jsonb_each(p_roles) AS r LOOP
        v_role_id := uuidv7();
        INSERT INTO public.roles (id, tenant_id, name, system_key)
        VALUES (v_role_id, v_tenant_id, v_role.value ->> 'name', v_role.key);
        INSERT INTO public.role_permissions (tenant_id, role_id, permission)
        SELECT v_tenant_id, v_role_id, p.permission
        FROM jsonb_array_elements_text(v_role.value -> 'permissions') AS p (permission);
        IF v_role.key = 'admin' THEN
            v_admin_role_id := v_role_id;
        END IF;
    END LOOP;

    INSERT INTO public.invitations (
        id, tenant_id, email, provider, role_id, token_hash,
        invited_by_kind, issued_by_platform_execution_id, expires_at
    ) VALUES (
        v_invitation_id, v_tenant_id, p_email, p_provider, v_admin_role_id, p_token_hash,
        'platform_job', p_execution_id, now() + interval '7 days'
    );
    PERFORM public.sign_off_access_change_set_internal(v_tenant_id, v_change_set_id);

    -- Never the email: these rows are never purged (STY-104 D12).
    INSERT INTO public.platform_audit_log (
        action, actor_kind, actor_ref, target_type, target_id, reason, details
    ) VALUES (
        'tenant.created', 'platform_job', p_execution_id, 'tenant', v_tenant_id, p_reason,
        jsonb_build_object('tenant_id', v_tenant_id, 'tenant_slug', p_slug,
                           'invitation_id', v_invitation_id, 'provider', p_provider)
    );

    RETURN QUERY SELECT v_tenant_id, v_invitation_id;
END;
$fn$;
