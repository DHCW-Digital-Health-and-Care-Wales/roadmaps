"""Tenant families and categories with `lists`-scope change sets (STY-115).

Creates the tenant-owned `families` and `categories` tables under forced row-level
security, reserving each English name within its tenant across active and retired rows
(D3), grants `roadmaps_app` `SELECT`, `INSERT` and column-scoped `UPDATE` (D5), and
installs the `roadmaps_history_definer` `SECURITY DEFINER` routines that open and sign
off `'lists'` change sets, guard every list write and record its change summaries.

Until `snapshots` lands, no route, import, job or data fix writes lists (ADR-015 _STY-115
and STY-116 amendments_, STY-115 D6); that rule is held by review. The internal,
non-person routines are narrowed to match (D7): they accept only `list_change` and grant
`EXECUTE` to no other role.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from roadmaps_api.database import TENANT_POLICY
from roadmaps_api.migrations import UpgradeOnlyError

revision: str = "0004_families_and_categories"
down_revision: str | None = "0003_sign_in_and_sessions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUIDV7 = sa.text("uuidv7()")
NOW = sa.text("now()")
LIST_TABLES = ("families", "categories")


def _list_table_columns(table: str) -> list[sa.Column[object] | sa.Constraint]:
    """The columns and constraints `families` and `categories` share (S1)."""
    return [
        sa.Column("id", sa.Uuid(), server_default=UUIDV7, nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("name_en", sa.Text(), nullable=False),
        sa.Column("name_cy", sa.Text(), nullable=True),
        sa.Column("retired_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name=f"pk_{table}"),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], ondelete="RESTRICT", name=f"fk_{table}_tenant_id_tenants"
        ),
        sa.UniqueConstraint("tenant_id", "id", name=f"uq_{table}_tenant_id_id"),
        sa.CheckConstraint("btrim(name_en) <> ''", name=f"ck_{table}_name_en_non_blank"),
        sa.CheckConstraint(
            "name_cy IS NULL OR btrim(name_cy) <> ''", name=f"ck_{table}_name_cy_non_blank"
        ),
    ]


def _create_list_tables() -> None:
    op.create_table(
        "families",
        *_list_table_columns("families"),
        sa.Column("colour", sa.Text(), nullable=False),
        sa.CheckConstraint("colour ~ '^#[0-9a-f]{6}$'", name="ck_families_colour_format"),
    )
    op.create_table("categories", *_list_table_columns("categories"))
    # A retired entry keeps its name reserved (ADR-015 Option 31, STY-115 D3).
    for table in LIST_TABLES:
        op.create_index(
            f"uq_{table}_tenant_id_name_en_key",
            table,
            ["tenant_id", sa.text("lower(btrim(name_en))")],
            unique=True,
        )


def _enable_rls_and_grant() -> None:
    for table in LIST_TABLES:
        op.execute(
            f"ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY"
        )
        op.execute(
            f"CREATE POLICY tenant ON public.{table}"
            f" FOR ALL USING ({TENANT_POLICY}) WITH CHECK ({TENANT_POLICY})"
        )
        op.execute(f"GRANT SELECT, INSERT ON public.{table} TO roadmaps_app")
    # Column-scoped: id, tenant_id and created_at never change (D5).
    op.execute(
        "GRANT UPDATE (name_en, name_cy, colour, retired_at, updated_at)"
        " ON public.families TO roadmaps_app"
    )
    op.execute(
        "GRANT UPDATE (name_en, name_cy, retired_at, updated_at)"
        " ON public.categories TO roadmaps_app"
    )


def _create_lists_routines_and_triggers() -> None:
    op.execute("""
        CREATE FUNCTION public.open_lists_change_set_internal(
            p_tenant_id uuid,
            p_kind text,
            p_actor_kind text,
            p_actor_person_id uuid,
            p_actor_ref text,
            p_idempotency_key text,
            p_request_hash bytea,
            p_note text DEFAULT NULL,
            p_batch_ref uuid DEFAULT NULL
        )
        RETURNS TABLE (change_set_id uuid, revision bigint, is_replay boolean)
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = pg_catalog, public, pg_temp
        AS $fn$
        DECLARE
            v_xid text := pg_current_xact_id()::text;
            v_base_revision bigint;
            v_new_revision bigint;
            v_change_set_id uuid;
            v_existing record;
        BEGIN
            IF p_tenant_id IS NULL THEN
                RAISE EXCEPTION 'tenant context is required' USING ERRCODE = '22023';
            END IF;
            -- Only list changes until snapshots land: no import or data-fix change set
            -- (ADR-015 STY-115 and STY-116 amendments, STY-115 D7).
            IF p_kind IS NULL OR p_kind <> 'list_change' THEN
                RAISE EXCEPTION 'invalid lists change set kind' USING ERRCODE = '22023';
            END IF;
            IF p_actor_kind IS NULL OR p_actor_kind NOT IN ('person', 'platform_job', 'system')
            THEN
                RAISE EXCEPTION 'invalid change set actor' USING ERRCODE = '22023';
            END IF;
            IF (p_actor_kind = 'person' AND (p_actor_person_id IS NULL OR p_actor_ref IS NOT NULL))
                OR (
                    p_actor_kind IN ('platform_job', 'system')
                    AND (
                        p_actor_person_id IS NOT NULL
                        OR p_actor_ref IS NULL
                        OR btrim(p_actor_ref) = ''
                    )
                )
            THEN
                RAISE EXCEPTION 'invalid change set actor' USING ERRCODE = '22023';
            END IF;
            IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
                RAISE EXCEPTION 'idempotency key is required' USING ERRCODE = '22023';
            END IF;
            IF p_request_hash IS NULL OR octet_length(p_request_hash) <> 32 THEN
                RAISE EXCEPTION 'request hash must be 32 bytes' USING ERRCODE = '22023';
            END IF;
            IF p_note IS NOT NULL AND btrim(p_note) = '' THEN
                RAISE EXCEPTION 'note must not be blank' USING ERRCODE = '22023';
            END IF;

            IF EXISTS (
                SELECT 1
                FROM public.change_sets AS cs
                WHERE cs.opened_xid = v_xid
                  AND NOT EXISTS (
                      SELECT 1
                      FROM public.change_set_signoffs AS s
                      WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
                  )
            ) THEN
                RAISE EXCEPTION 'another change set is already open in this transaction'
                    USING ERRCODE = 'P0001';
            END IF;

            SELECT ts.revision INTO v_base_revision
            FROM public.tenant_scopes AS ts
            WHERE ts.tenant_id = p_tenant_id AND ts.scope = 'lists'
            FOR UPDATE;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'lists scope lock row not found' USING ERRCODE = 'P0002';
            END IF;

            SELECT
                cs.id,
                cs.revision,
                cs.scope,
                cs.kind,
                cs.actor_kind,
                cs.actor_person_id,
                cs.actor_ref,
                cs.request_hash
            INTO v_existing
            FROM public.change_sets AS cs
            WHERE cs.tenant_id = p_tenant_id AND cs.idempotency_key = p_idempotency_key;

            IF FOUND THEN
                IF v_existing.scope = 'lists'
                    AND v_existing.kind = p_kind
                    AND v_existing.actor_kind = p_actor_kind
                    AND v_existing.actor_person_id IS NOT DISTINCT FROM p_actor_person_id
                    AND v_existing.actor_ref IS NOT DISTINCT FROM p_actor_ref
                    AND v_existing.request_hash = p_request_hash
                THEN
                    RETURN QUERY SELECT v_existing.id, v_existing.revision, true;
                    RETURN;
                END IF;
                RAISE EXCEPTION 'idempotency key already used with another payload or actor'
                    USING ERRCODE = '23505';
            END IF;

            v_new_revision := v_base_revision + 1;
            UPDATE public.tenant_scopes
            SET revision = v_new_revision, updated_at = now()
            WHERE tenant_id = p_tenant_id AND scope = 'lists';

            INSERT INTO public.change_sets (
                tenant_id,
                scope,
                scope_id,
                kind,
                actor_kind,
                actor_person_id,
                actor_ref,
                base_revision,
                revision,
                idempotency_key,
                request_hash,
                note,
                batch_ref,
                opened_xid
            ) VALUES (
                p_tenant_id,
                'lists',
                NULL,
                p_kind,
                p_actor_kind,
                p_actor_person_id,
                p_actor_ref,
                v_base_revision,
                v_new_revision,
                p_idempotency_key,
                p_request_hash,
                p_note,
                p_batch_ref,
                v_xid
            )
            RETURNING id INTO v_change_set_id;

            RETURN QUERY SELECT v_change_set_id, v_new_revision, false;
        END;
        $fn$;
    """)

    op.execute("""
        CREATE FUNCTION public.open_lists_change_set(
            p_idempotency_key text,
            p_request_hash bytea,
            p_note text DEFAULT NULL,
            p_batch_ref uuid DEFAULT NULL
        )
        RETURNS TABLE (change_set_id uuid, revision bigint, is_replay boolean)
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = pg_catalog, public, pg_temp
        AS $fn$
        DECLARE
            v_tenant_id uuid := NULLIF(current_setting('app.tenant_id', true), '')::uuid;
            v_person_id uuid := NULLIF(current_setting('app.person_id', true), '')::uuid;
        BEGIN
            IF v_tenant_id IS NULL THEN
                RAISE EXCEPTION 'tenant context is required' USING ERRCODE = '22023';
            END IF;
            IF v_person_id IS NULL THEN
                RAISE EXCEPTION 'person context is required' USING ERRCODE = '22023';
            END IF;
            RETURN QUERY
            SELECT r.change_set_id, r.revision, r.is_replay
            FROM public.open_lists_change_set_internal(
                v_tenant_id,
                'list_change',
                'person',
                v_person_id,
                NULL,
                p_idempotency_key,
                p_request_hash,
                p_note,
                p_batch_ref
            ) AS r;
        END;
        $fn$;
    """)

    op.execute("""
        CREATE FUNCTION public.sign_off_lists_change_set_internal(
            p_tenant_id uuid,
            p_change_set_id uuid
        )
        RETURNS void
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = pg_catalog, public, pg_temp
        AS $fn$
        DECLARE
            v_xid text := pg_current_xact_id()::text;
        BEGIN
            IF p_tenant_id IS NULL OR p_change_set_id IS NULL THEN
                RAISE EXCEPTION 'change set identifier is required' USING ERRCODE = '22023';
            END IF;

            IF NOT EXISTS (
                SELECT 1
                FROM public.change_sets AS cs
                WHERE cs.tenant_id = p_tenant_id
                  AND cs.id = p_change_set_id
                  AND cs.scope = 'lists'
                  AND cs.opened_xid = v_xid
                  AND NOT EXISTS (
                      SELECT 1
                      FROM public.change_set_signoffs AS s
                      WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
                  )
            ) THEN
                RAISE EXCEPTION 'no matching open lists change set in this transaction'
                    USING ERRCODE = 'P0001';
            END IF;

            INSERT INTO public.change_set_signoffs (tenant_id, change_set_id, signed_off_xid)
            VALUES (p_tenant_id, p_change_set_id, v_xid);
        END;
        $fn$;
    """)

    op.execute("""
        CREATE FUNCTION public.sign_off_lists_change_set(p_change_set_id uuid)
        RETURNS void
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = pg_catalog, public, pg_temp
        AS $fn$
        DECLARE
            v_tenant_id uuid := NULLIF(current_setting('app.tenant_id', true), '')::uuid;
            v_person_id uuid := NULLIF(current_setting('app.person_id', true), '')::uuid;
            v_xid text := pg_current_xact_id()::text;
        BEGIN
            IF v_tenant_id IS NULL THEN
                RAISE EXCEPTION 'tenant context is required' USING ERRCODE = '22023';
            END IF;
            IF v_person_id IS NULL THEN
                RAISE EXCEPTION 'person context is required' USING ERRCODE = '22023';
            END IF;
            IF p_change_set_id IS NULL THEN
                RAISE EXCEPTION 'change set identifier is required' USING ERRCODE = '22023';
            END IF;

            IF NOT EXISTS (
                SELECT 1
                FROM public.change_sets AS cs
                WHERE cs.tenant_id = v_tenant_id
                  AND cs.id = p_change_set_id
                  AND cs.scope = 'lists'
                  AND cs.actor_kind = 'person'
                  AND cs.actor_person_id = v_person_id
                  AND cs.opened_xid = v_xid
                  AND NOT EXISTS (
                      SELECT 1
                      FROM public.change_set_signoffs AS s
                      WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
                  )
            ) THEN
                RAISE EXCEPTION 'no matching open lists change set in this transaction'
                    USING ERRCODE = 'P0001';
            END IF;

            INSERT INTO public.change_set_signoffs (tenant_id, change_set_id, signed_off_xid)
            VALUES (v_tenant_id, p_change_set_id, v_xid);
        END;
        $fn$;
    """)

    op.execute("""
        CREATE FUNCTION public.guard_lists_working_write()
        RETURNS trigger
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = pg_catalog, public, pg_temp
        AS $fn$
        DECLARE
            v_xid text := pg_current_xact_id()::text;
            v_open record;
            v_row_tenant_id uuid;
        BEGIN
            SELECT cs.id, cs.tenant_id, cs.scope
            INTO v_open
            FROM public.change_sets AS cs
            WHERE cs.opened_xid = v_xid
              AND NOT EXISTS (
                  SELECT 1
                  FROM public.change_set_signoffs AS s
                  WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
              )
            LIMIT 1;

            IF NOT FOUND THEN
                IF EXISTS (
                    SELECT 1 FROM public.change_set_signoffs AS s WHERE s.signed_off_xid = v_xid
                ) THEN
                    RAISE EXCEPTION 'write after change set sign-off is forbidden'
                        USING ERRCODE = 'P0001';
                END IF;
                RAISE EXCEPTION 'lists write requires an open change set'
                    USING ERRCODE = 'P0001';
            END IF;

            IF v_open.scope <> 'lists' THEN
                RAISE EXCEPTION 'write outside open change set scope' USING ERRCODE = 'P0001';
            END IF;

            IF TG_OP = 'DELETE' THEN
                v_row_tenant_id := OLD.tenant_id;
            ELSIF TG_OP = 'INSERT' THEN
                v_row_tenant_id := NEW.tenant_id;
            ELSE
                IF OLD.tenant_id IS DISTINCT FROM NEW.tenant_id THEN
                    RAISE EXCEPTION 'write outside open change set scope' USING ERRCODE = 'P0001';
                END IF;
                v_row_tenant_id := NEW.tenant_id;
            END IF;

            IF v_row_tenant_id IS DISTINCT FROM v_open.tenant_id THEN
                RAISE EXCEPTION 'write outside open change set scope' USING ERRCODE = 'P0001';
            END IF;

            RETURN NULL;
        END;
        $fn$;
    """)

    op.execute("""
        CREATE FUNCTION public.record_lists_change_summary()
        RETURNS trigger
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = pg_catalog, public, pg_temp
        AS $fn$
        DECLARE
            v_xid text := pg_current_xact_id()::text;
            v_open record;
            v_entity_type text;
            v_allowed text[];
            v_old_json jsonb;
            v_new_json jsonb;
            v_filtered jsonb;
            v_col text;
        BEGIN
            SELECT cs.id, cs.tenant_id
            INTO v_open
            FROM public.change_sets AS cs
            WHERE cs.opened_xid = v_xid
              AND cs.scope = 'lists'
              AND NOT EXISTS (
                  SELECT 1
                  FROM public.change_set_signoffs AS s
                  WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
              )
            LIMIT 1;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'lists write requires an open change set'
                    USING ERRCODE = 'P0001';
            END IF;

            -- Explicit allow-lists: never the row's keys, tenant or timestamps of record.
            CASE TG_TABLE_NAME
                WHEN 'families' THEN
                    v_entity_type := 'family';
                    v_allowed := ARRAY['name_en', 'name_cy', 'colour', 'retired_at'];
                WHEN 'categories' THEN
                    v_entity_type := 'category';
                    v_allowed := ARRAY['name_en', 'name_cy', 'retired_at'];
                ELSE
                    RAISE EXCEPTION 'unsupported table for lists summary' USING ERRCODE = 'P0001';
            END CASE;

            IF TG_OP = 'INSERT' THEN
                v_new_json := to_jsonb(NEW);
                SELECT jsonb_object_agg(col, v_new_json -> col)
                INTO v_filtered
                FROM unnest(v_allowed) AS col;

                INSERT INTO public.change_summaries (
                    tenant_id, change_set_id, entity_type, entity_id,
                    action, field, old_value, new_value
                ) VALUES (
                    NEW.tenant_id, v_open.id, v_entity_type, NEW.id,
                    'added', NULL, NULL, v_filtered
                );
                RETURN NEW;
            ELSIF TG_OP = 'DELETE' THEN
                v_old_json := to_jsonb(OLD);
                SELECT jsonb_object_agg(col, v_old_json -> col)
                INTO v_filtered
                FROM unnest(v_allowed) AS col;

                INSERT INTO public.change_summaries (
                    tenant_id, change_set_id, entity_type, entity_id,
                    action, field, old_value, new_value
                ) VALUES (
                    OLD.tenant_id, v_open.id, v_entity_type, OLD.id,
                    'removed', NULL, v_filtered, NULL
                );
                RETURN OLD;
            ELSE
                v_old_json := to_jsonb(OLD);
                v_new_json := to_jsonb(NEW);
                FOREACH v_col IN ARRAY v_allowed LOOP
                    IF (v_old_json -> v_col) IS DISTINCT FROM (v_new_json -> v_col) THEN
                        INSERT INTO public.change_summaries (
                            tenant_id, change_set_id, entity_type, entity_id,
                            action, field, old_value, new_value
                        ) VALUES (
                            NEW.tenant_id, v_open.id, v_entity_type, NEW.id,
                            'changed', v_col, v_old_json -> v_col, v_new_json -> v_col
                        );
                    END IF;
                END LOOP;
                RETURN NEW;
            END IF;
        END;
        $fn$;
    """)

    definer_routines = (
        (
            "public.open_lists_change_set_internal"
            "(uuid, text, text, uuid, text, text, bytea, text, uuid)"
        ),
        "public.open_lists_change_set(text, bytea, text, uuid)",
        "public.sign_off_lists_change_set_internal(uuid, uuid)",
        "public.sign_off_lists_change_set(uuid)",
        "public.guard_lists_working_write()",
        "public.record_lists_change_summary()",
    )
    for routine in definer_routines:
        op.execute(f"REVOKE ALL ON FUNCTION {routine} FROM PUBLIC")
    op.execute(
        "GRANT EXECUTE ON FUNCTION public.open_lists_change_set(text, bytea, text, uuid)"
        " TO roadmaps_app"
    )
    op.execute("GRANT EXECUTE ON FUNCTION public.sign_off_lists_change_set(uuid) TO roadmaps_app")

    # AFTER triggers so CHECK constraints and RLS WITH CHECK run first; the numeric
    # prefixes run the guard (01) before the summary (02). Attached while roadmaps_owner
    # still owns the trigger functions.
    for table in LIST_TABLES:
        op.execute(
            f"CREATE TRIGGER trg_{table}_01_lists_guard"
            f" AFTER INSERT OR UPDATE OR DELETE ON public.{table}"
            " FOR EACH ROW EXECUTE FUNCTION public.guard_lists_working_write()"
        )
        op.execute(
            f"CREATE TRIGGER trg_{table}_02_lists_summary"
            f" AFTER INSERT OR UPDATE OR DELETE ON public.{table}"
            " FOR EACH ROW EXECUTE FUNCTION public.record_lists_change_summary()"
        )

    # Hand the routines to roadmaps_history_definer, revoking its temporary schema CREATE
    # before the migration commits (EPC-024 delivery notes, STY-103 D1).
    op.execute("GRANT CREATE ON SCHEMA public TO roadmaps_history_definer")
    for routine in definer_routines:
        op.execute(f"ALTER FUNCTION {routine} OWNER TO roadmaps_history_definer")
    op.execute("REVOKE CREATE ON SCHEMA public FROM roadmaps_history_definer")


def upgrade() -> None:
    _create_list_tables()
    _enable_rls_and_grant()
    _create_lists_routines_and_triggers()


def downgrade() -> None:
    raise UpgradeOnlyError
