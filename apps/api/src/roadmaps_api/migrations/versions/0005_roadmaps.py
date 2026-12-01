"""Tenant roadmaps with `roadmap`-scope change sets (STY-116).

Creates the tenant-owned `roadmaps` table under forced row-level security: its family
and category belong to its tenant through composite foreign keys, its slug stays
reserved within its tenant across active and retired roadmaps, Welsh text needs its
English, and it holds no colour of its own (D3) and an interim `published` flag (D2).
`roadmaps_app` holds `SELECT`, `INSERT` and a column-scoped `UPDATE` that leaves out the
keys, `created_at` and `revision` (D6), and the slug and short name, which never change
(D10).

Installs the `roadmaps_history_definer` `SECURITY DEFINER` routines that open and sign
off a `'roadmap'` change set on one roadmap, guard every roadmap write and record its
change summaries. Opening takes a lock on the roadmap's id, so opens on one roadmap queue
even before it exists, then locks an existing roadmap's row and moves its revision on,
the definer holding `UPDATE` on that column alone. The guard refuses a row whose revision
is not its change set's (D6), sign-off refuses a change set whose roadmap is not at its
revision, and no two change sets on one roadmap share a revision (D11). A person saves or
retires; the internal routines, which grant `EXECUTE` to no other role, also import.
Until `snapshots` lands, no route, import, job or data fix writes roadmaps (ADR-015
_STY-115 and STY-116 amendments_, D7); that rule is held by review.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from roadmaps_api.database import TENANT_POLICY
from roadmaps_api.migrations import UpgradeOnlyError

revision: str = "0005_roadmaps"
down_revision: str | None = "0004_families_and_categories"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUIDV7 = sa.text("uuidv7()")
NOW = sa.text("now()")
OPTIONAL_BILINGUAL_FIELDS = ("status_label", "vision", "service_description")
# Every column but the keys, `created_at`, the definer's `revision` (D6) and the slug and
# short name, which never change (ADR-015 _Names stay reserved_, D10).
APP_UPDATABLE_COLUMNS = (
    "title_en",
    "title_cy",
    "published",
    "family_id",
    "category_id",
    "status_label_en",
    "status_label_cy",
    "product_lead",
    "last_updated",
    "vision_en",
    "vision_cy",
    "service_description_en",
    "service_description_cy",
    "retired_at",
    "updated_at",
)


def _optional_bilingual_columns() -> list[sa.Column[object] | sa.Constraint]:
    items: list[sa.Column[object] | sa.Constraint] = []
    for field in OPTIONAL_BILINGUAL_FIELDS:
        items += [
            sa.Column(f"{field}_en", sa.Text(), nullable=True),
            sa.Column(f"{field}_cy", sa.Text(), nullable=True),
            sa.CheckConstraint(
                f"{field}_en IS NULL OR btrim({field}_en) <> ''",
                name=f"ck_roadmaps_{field}_en_non_blank",
            ),
            sa.CheckConstraint(
                f"{field}_cy IS NULL OR ({field}_en IS NOT NULL AND btrim({field}_cy) <> '')",
                name=f"ck_roadmaps_{field}_cy_needs_en",
            ),
        ]
    return items


def _create_roadmaps_table() -> None:
    op.create_table(
        "roadmaps",
        sa.Column("id", sa.Uuid(), server_default=UUIDV7, nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("short_name", sa.Text(), nullable=False),
        sa.Column("slug", sa.Text(), nullable=False),
        sa.Column("title_en", sa.Text(), nullable=False),
        sa.Column("title_cy", sa.Text(), nullable=True),
        sa.Column("published", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("family_id", sa.Uuid(), nullable=True),
        sa.Column("category_id", sa.Uuid(), nullable=True),
        sa.Column("product_lead", sa.Text(), nullable=True),
        sa.Column("last_updated", sa.Date(), nullable=True),
        *_optional_bilingual_columns(),
        sa.Column("revision", sa.BigInteger(), nullable=False),
        sa.Column("retired_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_roadmaps"),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], ondelete="RESTRICT", name="fk_roadmaps_tenant_id_tenants"
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "family_id"],
            ["families.tenant_id", "families.id"],
            ondelete="RESTRICT",
            name="fk_roadmaps_tenant_id_family_id_families",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "category_id"],
            ["categories.tenant_id", "categories.id"],
            ondelete="RESTRICT",
            name="fk_roadmaps_tenant_id_category_id_categories",
        ),
        sa.UniqueConstraint("tenant_id", "id", name="uq_roadmaps_tenant_id_id"),
        # A retired roadmap keeps its slug reserved.
        sa.UniqueConstraint("tenant_id", "slug", name="uq_roadmaps_tenant_id_slug"),
        sa.CheckConstraint("btrim(short_name) <> ''", name="ck_roadmaps_short_name_non_blank"),
        sa.CheckConstraint(
            "char_length(short_name) <= 100", name="ck_roadmaps_short_name_max_length"
        ),
        sa.CheckConstraint("slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'", name="ck_roadmaps_slug_format"),
        sa.CheckConstraint("btrim(title_en) <> ''", name="ck_roadmaps_title_en_non_blank"),
        sa.CheckConstraint(
            "title_cy IS NULL OR btrim(title_cy) <> ''", name="ck_roadmaps_title_cy_non_blank"
        ),
        sa.CheckConstraint(
            "product_lead IS NULL OR btrim(product_lead) <> ''",
            name="ck_roadmaps_product_lead_non_blank",
        ),
        sa.CheckConstraint("revision >= 1", name="ck_roadmaps_revision_positive"),
    )


def _enable_rls_and_grant() -> None:
    op.execute("ALTER TABLE public.roadmaps ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY tenant ON public.roadmaps"
        f" FOR ALL USING ({TENANT_POLICY}) WITH CHECK ({TENANT_POLICY})"
    )
    # The internal routines run without a tenant setting, so the definer reads and moves
    # a revision by the tenant and roadmap it is given, as it does `tenant_scopes`.
    op.execute(
        "CREATE POLICY history_definer_select ON public.roadmaps"
        " FOR SELECT TO roadmaps_history_definer USING (true)"
    )
    op.execute(
        "CREATE POLICY history_definer_update ON public.roadmaps"
        " FOR UPDATE TO roadmaps_history_definer USING (true) WITH CHECK (true)"
    )
    op.execute("GRANT SELECT, INSERT ON public.roadmaps TO roadmaps_app")
    op.execute(
        f"GRANT UPDATE ({', '.join(APP_UPDATABLE_COLUMNS)}) ON public.roadmaps TO roadmaps_app"
    )
    op.execute(
        "GRANT SELECT (id, tenant_id, revision) ON public.roadmaps TO roadmaps_history_definer"
    )
    op.execute("GRANT UPDATE (revision) ON public.roadmaps TO roadmaps_history_definer")


def _index_roadmap_revisions() -> None:
    """One change set per revision of a roadmap, whoever writes it (D11)."""
    op.create_index(
        "uq_change_sets_roadmap_revision",
        "change_sets",
        ["tenant_id", "scope_id", "revision"],
        unique=True,
        postgresql_where=sa.text("scope = 'roadmap'"),
    )


def _create_open_routines() -> None:
    op.execute("""
        CREATE FUNCTION public.open_roadmap_change_set_internal(
            p_tenant_id uuid,
            p_roadmap_id uuid,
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
            v_roadmap_exists boolean;
            v_new_revision bigint;
            v_change_set_id uuid;
            v_existing record;
        BEGIN
            IF p_tenant_id IS NULL THEN
                RAISE EXCEPTION 'tenant context is required' USING ERRCODE = '22023';
            END IF;
            IF p_roadmap_id IS NULL THEN
                RAISE EXCEPTION 'roadmap identifier is required' USING ERRCODE = '22023';
            END IF;
            -- Only what the seeder and a person's save or retirement need until snapshots
            -- land (ADR-015 STY-115 and STY-116 amendments, STY-116 S2-S3).
            IF p_kind IS NULL OR p_kind NOT IN ('import', 'save', 'retire') THEN
                RAISE EXCEPTION 'invalid roadmap change set kind' USING ERRCODE = '22023';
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

            -- Opens on one roadmap queue on its id, which a new roadmap has before its row
            -- (D11); then its row is its scope's lock, and a new roadmap starts from 0.
            PERFORM pg_advisory_xact_lock(
                hashtextextended('roadmap:' || p_tenant_id::text || ':' || p_roadmap_id::text, 0)
            );
            SELECT r.revision INTO v_base_revision
            FROM public.roadmaps AS r
            WHERE r.tenant_id = p_tenant_id AND r.id = p_roadmap_id
            FOR UPDATE;
            v_roadmap_exists := FOUND;
            IF NOT v_roadmap_exists THEN
                v_base_revision := 0;
            END IF;

            SELECT
                cs.id,
                cs.revision,
                cs.scope,
                cs.scope_id,
                cs.kind,
                cs.actor_kind,
                cs.actor_person_id,
                cs.actor_ref,
                cs.request_hash
            INTO v_existing
            FROM public.change_sets AS cs
            WHERE cs.tenant_id = p_tenant_id AND cs.idempotency_key = p_idempotency_key;

            IF FOUND THEN
                IF v_existing.scope = 'roadmap'
                    AND v_existing.scope_id = p_roadmap_id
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
                'roadmap',
                p_roadmap_id,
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

            -- After the change set exists, so the guard admits the move (STY-116 D6).
            IF v_roadmap_exists THEN
                UPDATE public.roadmaps AS r
                SET revision = v_new_revision
                WHERE r.tenant_id = p_tenant_id AND r.id = p_roadmap_id;
            END IF;

            RETURN QUERY SELECT v_change_set_id, v_new_revision, false;
        END;
        $fn$;
    """)

    op.execute("""
        CREATE FUNCTION public.open_roadmap_change_set(
            p_roadmap_id uuid,
            p_kind text,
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
            -- A person saves or retires a roadmap; importing is the seeder's.
            IF p_kind IS NULL OR p_kind NOT IN ('save', 'retire') THEN
                RAISE EXCEPTION 'invalid roadmap change set kind' USING ERRCODE = '22023';
            END IF;
            RETURN QUERY
            SELECT r.change_set_id, r.revision, r.is_replay
            FROM public.open_roadmap_change_set_internal(
                v_tenant_id,
                p_roadmap_id,
                p_kind,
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


def _create_sign_off_routines() -> None:
    op.execute("""
        CREATE FUNCTION public.sign_off_roadmap_change_set_internal(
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
                  AND cs.scope = 'roadmap'
                  AND cs.opened_xid = v_xid
                  AND NOT EXISTS (
                      SELECT 1
                      FROM public.change_set_signoffs AS s
                      WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
                  )
            ) THEN
                RAISE EXCEPTION 'no matching open roadmap change set in this transaction'
                    USING ERRCODE = 'P0001';
            END IF;

            -- Every signed-off change set leaves its roadmap at its revision (D11).
            IF NOT EXISTS (
                SELECT 1
                FROM public.change_sets AS cs
                JOIN public.roadmaps AS r
                  ON r.tenant_id = cs.tenant_id AND r.id = cs.scope_id AND r.revision = cs.revision
                WHERE cs.tenant_id = p_tenant_id AND cs.id = p_change_set_id
            ) THEN
                RAISE EXCEPTION 'roadmap change set has no roadmap at its revision'
                    USING ERRCODE = 'P0001';
            END IF;

            INSERT INTO public.change_set_signoffs (tenant_id, change_set_id, signed_off_xid)
            VALUES (p_tenant_id, p_change_set_id, v_xid);
        END;
        $fn$;
    """)

    op.execute("""
        CREATE FUNCTION public.sign_off_roadmap_change_set(p_change_set_id uuid)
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
                  AND cs.scope = 'roadmap'
                  AND cs.actor_kind = 'person'
                  AND cs.actor_person_id = v_person_id
                  AND cs.opened_xid = v_xid
                  AND NOT EXISTS (
                      SELECT 1
                      FROM public.change_set_signoffs AS s
                      WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
                  )
            ) THEN
                RAISE EXCEPTION 'no matching open roadmap change set in this transaction'
                    USING ERRCODE = 'P0001';
            END IF;

            IF NOT EXISTS (
                SELECT 1
                FROM public.change_sets AS cs
                JOIN public.roadmaps AS r
                  ON r.tenant_id = cs.tenant_id AND r.id = cs.scope_id AND r.revision = cs.revision
                WHERE cs.tenant_id = v_tenant_id AND cs.id = p_change_set_id
            ) THEN
                RAISE EXCEPTION 'roadmap change set has no roadmap at its revision'
                    USING ERRCODE = 'P0001';
            END IF;

            INSERT INTO public.change_set_signoffs (tenant_id, change_set_id, signed_off_xid)
            VALUES (v_tenant_id, p_change_set_id, v_xid);
        END;
        $fn$;
    """)


def _create_trigger_routines() -> None:
    op.execute("""
        CREATE FUNCTION public.guard_roadmap_working_write()
        RETURNS trigger
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = pg_catalog, public, pg_temp
        AS $fn$
        DECLARE
            v_xid text := pg_current_xact_id()::text;
            v_open record;
            v_row_tenant_id uuid;
            v_row_id uuid;
        BEGIN
            SELECT cs.id, cs.tenant_id, cs.scope, cs.scope_id, cs.revision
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
                RAISE EXCEPTION 'roadmap write requires an open change set'
                    USING ERRCODE = 'P0001';
            END IF;

            IF v_open.scope <> 'roadmap' THEN
                RAISE EXCEPTION 'write outside open change set scope' USING ERRCODE = 'P0001';
            END IF;

            IF TG_OP = 'DELETE' THEN
                v_row_tenant_id := OLD.tenant_id;
                v_row_id := OLD.id;
            ELSE
                IF TG_OP = 'UPDATE' AND (
                    OLD.tenant_id IS DISTINCT FROM NEW.tenant_id
                    OR OLD.id IS DISTINCT FROM NEW.id
                ) THEN
                    RAISE EXCEPTION 'write outside open change set scope' USING ERRCODE = 'P0001';
                END IF;
                v_row_tenant_id := NEW.tenant_id;
                v_row_id := NEW.id;
            END IF;

            -- One roadmap per change set: the one it was opened on, in its tenant.
            IF v_row_tenant_id IS DISTINCT FROM v_open.tenant_id
                OR v_row_id IS DISTINCT FROM v_open.scope_id
            THEN
                RAISE EXCEPTION 'write outside open change set scope' USING ERRCODE = 'P0001';
            END IF;

            -- The revision is the change set's: only opening it moves it on (STY-116 D6).
            IF TG_OP <> 'DELETE' AND NEW.revision IS DISTINCT FROM v_open.revision THEN
                RAISE EXCEPTION 'roadmap revision does not match its change set'
                    USING ERRCODE = 'P0001';
            END IF;

            RETURN NULL;
        END;
        $fn$;
    """)

    op.execute("""
        CREATE FUNCTION public.record_roadmap_change_summary()
        RETURNS trigger
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = pg_catalog, public, pg_temp
        AS $fn$
        DECLARE
            v_xid text := pg_current_xact_id()::text;
            v_open record;
            -- Explicit allow-list: never the row's keys, revision or timestamps of record.
            v_allowed text[] := ARRAY[
                'short_name', 'slug', 'title_en', 'title_cy', 'published',
                'family_id', 'category_id', 'status_label_en', 'status_label_cy',
                'product_lead', 'last_updated', 'vision_en', 'vision_cy',
                'service_description_en', 'service_description_cy', 'retired_at'
            ];
            v_old_json jsonb;
            v_new_json jsonb;
            v_filtered jsonb;
            v_col text;
        BEGIN
            SELECT cs.id
            INTO v_open
            FROM public.change_sets AS cs
            WHERE cs.opened_xid = v_xid
              AND cs.scope = 'roadmap'
              AND NOT EXISTS (
                  SELECT 1
                  FROM public.change_set_signoffs AS s
                  WHERE s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id
              )
            LIMIT 1;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'roadmap write requires an open change set'
                    USING ERRCODE = 'P0001';
            END IF;

            IF TG_OP = 'INSERT' THEN
                v_new_json := to_jsonb(NEW);
                SELECT jsonb_object_agg(col, v_new_json -> col)
                INTO v_filtered
                FROM unnest(v_allowed) AS col;

                INSERT INTO public.change_summaries (
                    tenant_id, change_set_id, entity_type, entity_id,
                    action, field, old_value, new_value
                ) VALUES (
                    NEW.tenant_id, v_open.id, 'roadmap', NEW.id,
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
                    OLD.tenant_id, v_open.id, 'roadmap', OLD.id,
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
                            NEW.tenant_id, v_open.id, 'roadmap', NEW.id,
                            'changed', v_col, v_old_json -> v_col, v_new_json -> v_col
                        );
                    END IF;
                END LOOP;
                RETURN NEW;
            END IF;
        END;
        $fn$;
    """)


DEFINER_ROUTINES = (
    (
        "public.open_roadmap_change_set_internal"
        "(uuid, uuid, text, text, uuid, text, text, bytea, text, uuid)"
    ),
    "public.open_roadmap_change_set(uuid, text, text, bytea, text, uuid)",
    "public.sign_off_roadmap_change_set_internal(uuid, uuid)",
    "public.sign_off_roadmap_change_set(uuid)",
    "public.guard_roadmap_working_write()",
    "public.record_roadmap_change_summary()",
)


def _grant_attach_and_hand_over() -> None:
    for routine in DEFINER_ROUTINES:
        op.execute(f"REVOKE ALL ON FUNCTION {routine} FROM PUBLIC")
    op.execute(
        "GRANT EXECUTE ON FUNCTION"
        " public.open_roadmap_change_set(uuid, text, text, bytea, text, uuid) TO roadmaps_app"
    )
    op.execute("GRANT EXECUTE ON FUNCTION public.sign_off_roadmap_change_set(uuid) TO roadmaps_app")

    # AFTER triggers so CHECK constraints and RLS WITH CHECK run first; the numeric
    # prefixes run the guard (01) before the summary (02). Attached while roadmaps_owner
    # still owns the trigger functions.
    op.execute(
        "CREATE TRIGGER trg_roadmaps_01_roadmap_guard"
        " AFTER INSERT OR UPDATE OR DELETE ON public.roadmaps"
        " FOR EACH ROW EXECUTE FUNCTION public.guard_roadmap_working_write()"
    )
    op.execute(
        "CREATE TRIGGER trg_roadmaps_02_roadmap_summary"
        " AFTER INSERT OR UPDATE OR DELETE ON public.roadmaps"
        " FOR EACH ROW EXECUTE FUNCTION public.record_roadmap_change_summary()"
    )

    # Hand the routines to roadmaps_history_definer, revoking its temporary schema CREATE
    # before the migration commits (EPC-024 delivery notes, STY-103 D1).
    op.execute("GRANT CREATE ON SCHEMA public TO roadmaps_history_definer")
    for routine in DEFINER_ROUTINES:
        op.execute(f"ALTER FUNCTION {routine} OWNER TO roadmaps_history_definer")
    op.execute("REVOKE CREATE ON SCHEMA public FROM roadmaps_history_definer")


def upgrade() -> None:
    _create_roadmaps_table()
    _enable_rls_and_grant()
    _index_roadmap_revisions()
    _create_open_routines()
    _create_sign_off_routines()
    _create_trigger_routines()
    _grant_attach_and_hand_over()


def downgrade() -> None:
    raise UpgradeOnlyError
