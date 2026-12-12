CREATE FUNCTION public.delete_person_uneditable_scratches(p_person_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_tenant_id uuid := NULLIF(current_setting('app.tenant_id', true), '')::uuid;
    v_person_id uuid := NULLIF(current_setting('app.person_id', true), '')::uuid;
    v_xid text := pg_current_xact_id()::text;
    v_edit_any boolean;
    v_edit boolean;
    v_deleted integer;
BEGIN
    IF v_tenant_id IS NULL THEN
        RAISE EXCEPTION 'tenant context is required' USING ERRCODE = '22023';
    END IF;
    IF v_person_id IS NULL THEN
        RAISE EXCEPTION 'person context is required' USING ERRCODE = '22023';
    END IF;
    IF p_person_id IS NULL THEN
        RAISE EXCEPTION 'person identifier is required' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.change_sets AS cs
        WHERE cs.tenant_id = v_tenant_id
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
        RAISE EXCEPTION 'no open access change set in this transaction'
            USING ERRCODE = 'P0001';
    END IF;

    -- The person's edit right as their active membership's role now gives it.
    SELECT
        coalesce(bool_or(rp.permission = 'roadmaps:edit-any'), false),
        coalesce(bool_or(rp.permission = 'roadmaps:edit'), false)
    INTO v_edit_any, v_edit
    FROM public.memberships AS m
    JOIN public.role_permissions AS rp
        ON rp.tenant_id = m.tenant_id AND rp.role_id = m.role_id
    WHERE m.tenant_id = v_tenant_id
      AND m.person_id = p_person_id
      AND m.ended_at IS NULL;

    DELETE FROM public.roadmap_scratches AS sc
    WHERE sc.tenant_id = v_tenant_id
      AND sc.person_id = p_person_id
      AND NOT v_edit_any
      AND NOT (
          v_edit
          AND EXISTS (
              SELECT 1
              FROM public.roadmap_assignments AS a
              WHERE a.tenant_id = sc.tenant_id
                AND a.roadmap_id = sc.roadmap_id
                AND a.person_id = sc.person_id
                AND a.ended_at IS NULL
          )
      );
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN v_deleted;
END;
$fn$;

CREATE FUNCTION public.delete_person_roadmap_scratch(p_roadmap_id uuid, p_person_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_tenant_id uuid := NULLIF(current_setting('app.tenant_id', true), '')::uuid;
    v_person_id uuid := NULLIF(current_setting('app.person_id', true), '')::uuid;
    v_xid text := pg_current_xact_id()::text;
    v_edit_any boolean;
    v_edit boolean;
    v_deleted integer;
BEGIN
    IF v_tenant_id IS NULL THEN
        RAISE EXCEPTION 'tenant context is required' USING ERRCODE = '22023';
    END IF;
    IF v_person_id IS NULL THEN
        RAISE EXCEPTION 'person context is required' USING ERRCODE = '22023';
    END IF;
    IF p_roadmap_id IS NULL OR p_person_id IS NULL THEN
        RAISE EXCEPTION 'roadmap and person identifiers are required' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.change_sets AS cs
        WHERE cs.tenant_id = v_tenant_id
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
        RAISE EXCEPTION 'no open access change set in this transaction'
            USING ERRCODE = 'P0001';
    END IF;

    -- The person's edit right as their active membership's role now gives it.
    SELECT
        coalesce(bool_or(rp.permission = 'roadmaps:edit-any'), false),
        coalesce(bool_or(rp.permission = 'roadmaps:edit'), false)
    INTO v_edit_any, v_edit
    FROM public.memberships AS m
    JOIN public.role_permissions AS rp
        ON rp.tenant_id = m.tenant_id AND rp.role_id = m.role_id
    WHERE m.tenant_id = v_tenant_id
      AND m.person_id = p_person_id
      AND m.ended_at IS NULL;

    IF v_edit_any OR (
        v_edit
        AND EXISTS (
            SELECT 1
            FROM public.roadmap_assignments AS a
            WHERE a.tenant_id = v_tenant_id
              AND a.roadmap_id = p_roadmap_id
              AND a.person_id = p_person_id
              AND a.ended_at IS NULL
        )
    ) THEN
        RAISE EXCEPTION 'the person can still edit the roadmap' USING ERRCODE = 'P0001';
    END IF;

    DELETE FROM public.roadmap_scratches AS sc
    WHERE sc.tenant_id = v_tenant_id
      AND sc.roadmap_id = p_roadmap_id
      AND sc.person_id = p_person_id;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN v_deleted;
END;
$fn$;
