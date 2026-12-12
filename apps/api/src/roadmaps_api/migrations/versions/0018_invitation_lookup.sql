CREATE FUNCTION public.lookup_invitation(p_token_hash bytea)
RETURNS TABLE (
    tenant_slug text,
    tenant_name_en text,
    tenant_name_cy text,
    invited_by_kind text,
    invited_by_display_name text,
    role_name text,
    role_system_key text,
    provider text,
    expires_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
BEGIN
    -- Valid pending, as `InvitationsRepository._valid_pending` tests it (STY-110 D9):
    -- neither revoked, redeemed nor expired, and issued by a platform job or by a
    -- person still enabled whose active membership in the tenant holds members:manage.
    RETURN QUERY
    SELECT
        t.slug,
        t.name_en,
        t.name_cy,
        i.invited_by_kind,
        p.display_name,
        r.name,
        r.system_key,
        i.provider,
        i.expires_at
    FROM public.invitations AS i
    JOIN public.tenants AS t ON t.id = i.tenant_id
    JOIN public.roles AS r ON r.tenant_id = i.tenant_id AND r.id = i.role_id
    LEFT JOIN public.people AS p ON p.id = i.invited_by_person_id
    WHERE i.token_hash = p_token_hash
      AND i.revoked_at IS NULL
      AND i.redeemed_at IS NULL
      AND i.expires_at > now()
      AND (
          i.invited_by_kind = 'platform_job'
          OR EXISTS (
              SELECT 1
              FROM public.people AS inviter
              JOIN public.memberships AS m ON m.person_id = inviter.id
              JOIN public.role_permissions AS rp
                  ON rp.tenant_id = m.tenant_id AND rp.role_id = m.role_id
              WHERE inviter.id = i.invited_by_person_id
                AND inviter.disabled_at IS NULL
                AND m.tenant_id = i.tenant_id
                AND m.ended_at IS NULL
                AND rp.permission = 'members:manage'
          )
      );
END;
$fn$;
