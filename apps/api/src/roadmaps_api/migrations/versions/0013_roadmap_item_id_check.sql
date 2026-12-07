CREATE FUNCTION public.roadmap_item_ids_taken_elsewhere(
    p_roadmap_id uuid,
    p_item_ids uuid[]
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_tenant_id uuid := NULLIF(current_setting('app.tenant_id', true), '')::uuid;
    v_xid text := pg_current_xact_id()::text;
BEGIN
    IF v_tenant_id IS NULL THEN
        RAISE EXCEPTION 'tenant context is required' USING ERRCODE = '22023';
    END IF;
    IF p_roadmap_id IS NULL THEN
        RAISE EXCEPTION 'roadmap identifier is required' USING ERRCODE = '22023';
    END IF;
    -- As many ids as a scratch holds new items, none of them null (STY-153).
    IF p_item_ids IS NULL
        OR cardinality(p_item_ids) > 500
        OR array_position(p_item_ids, NULL) IS NOT NULL
    THEN
        RAISE EXCEPTION 'item identifiers are invalid' USING ERRCODE = '22023';
    END IF;

    -- Asked only by a save holding the roadmap's lock: its open `'save'` change set on the
    -- roadmap, in its tenant, in this transaction (STY-147 S2).
    IF NOT EXISTS (
        SELECT 1
        FROM public.change_sets AS cs
        WHERE cs.tenant_id = v_tenant_id
          AND cs.scope = 'roadmap'
          AND cs.scope_id = p_roadmap_id
          AND cs.kind = 'save'
          AND cs.opened_xid = v_xid
          AND NOT EXISTS (
              SELECT 1
              FROM public.change_set_signoffs AS s
              WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
          )
    ) THEN
        RAISE EXCEPTION 'roadmap change set is not open' USING ERRCODE = 'P0001';
    END IF;

    -- Any tenant's item, read through the definer's policy: yes or no alone, never which
    -- id or whose, so another tenant's id answers as another roadmap's of this tenant
    -- does (TM-40). An id this roadmap holds is a new item saved already (ADR-012
    -- _STY-045_).
    RETURN EXISTS (
        SELECT 1
        FROM public.roadmap_items AS i
        WHERE i.id = ANY (p_item_ids)
          AND (i.tenant_id <> v_tenant_id OR i.roadmap_id <> p_roadmap_id)
    );
END;
$fn$;
