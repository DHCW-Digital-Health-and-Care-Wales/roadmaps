CREATE FUNCTION public.purge_invitations()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
    v_deleted bigint;
BEGIN
    DELETE FROM public.invitations AS i
    WHERE LEAST(i.redeemed_at, i.revoked_at, i.expires_at) < now() - interval '90 days'
      AND NOT EXISTS (
          SELECT 1 FROM public.sign_in_transactions AS tx
          WHERE tx.invitation_id = i.id
      );
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN v_deleted;
END;
$fn$;
