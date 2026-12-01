"""Sign-in transactions, server-side sessions, auth/purge definers and role RLS (STY-106).

Creates the shared `sessions` and `sign_in_transactions` tables with forced row-level
security, adds read-only `person_select` RLS policies on `roles` and `role_permissions`
(D7), grants minimal privileges to `roadmaps_auth_definer`, and installs the
`roadmaps_auth_definer` `SECURITY DEFINER` routines for sign-in, session management and
retention purges (D1, D12, D14, D15).

Its routines' `CREATE FUNCTION` statements are in `0003_sign_in_and_sessions.sql`, run
as written.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl

revision: str = "0003_sign_in_and_sessions"
down_revision: str | None = "0002_tenancy_and_access_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUIDV7 = sa.text("uuidv7()")
NOW = sa.text("now()")
AUTH_TABLES = ("sessions", "sign_in_transactions")


def _create_auth_tables() -> None:
    op.create_table(
        "sessions",
        sa.Column("id", sa.Uuid(), server_default=UUIDV7, nullable=False),
        sa.Column("token_hash", sa.LargeBinary(), nullable=False),
        sa.Column("person_id", sa.Uuid(), nullable=False),
        sa.Column("identity_id", sa.Uuid(), nullable=False),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("signed_in_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column(
            "last_activity_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False
        ),
        sa.Column("idle_expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("absolute_expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_sessions"),
        sa.ForeignKeyConstraint(
            ["person_id"], ["people.id"], ondelete="RESTRICT", name="fk_sessions_person_id_people"
        ),
        sa.ForeignKeyConstraint(
            ["identity_id"],
            ["identities.id"],
            ondelete="RESTRICT",
            name="fk_sessions_identity_id_identities",
        ),
        sa.UniqueConstraint("token_hash", name="uq_sessions_token_hash"),
        sa.CheckConstraint("octet_length(token_hash) = 32", name="token_hash_sha256"),
        sa.CheckConstraint("provider IN ('google', 'entra', 'local_mock')", name="provider"),
        sa.CheckConstraint("idle_expires_at > signed_in_at", name="idle_after_signed_in"),
        sa.CheckConstraint("idle_expires_at <= absolute_expires_at", name="idle_within_absolute"),
        sa.CheckConstraint(
            "absolute_expires_at <= signed_in_at + interval '10 hours 5 minutes'",
            name="absolute_max_lifetime",
        ),
        sa.CheckConstraint(
            "last_activity_at >= signed_in_at", name="last_activity_after_signed_in"
        ),
        sa.CheckConstraint(
            "revoked_at IS NULL OR revoked_at >= signed_in_at",
            name="revoked_after_signed_in",
        ),
    )
    op.create_index(
        "ix_sessions_person_id_active",
        "sessions",
        ["person_id"],
        postgresql_where=sa.text("revoked_at IS NULL"),
    )
    op.create_index("ix_sessions_absolute_expires_at", "sessions", ["absolute_expires_at"])

    op.create_table(
        "sign_in_transactions",
        sa.Column("id", sa.Uuid(), server_default=UUIDV7, nullable=False),
        sa.Column("state_hash", sa.LargeBinary(), nullable=False),
        sa.Column("cookie_token_hash", sa.LargeBinary(), nullable=False),
        sa.Column("nonce", sa.Text(), nullable=False),
        sa.Column("code_verifier", sa.Text(), nullable=False),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("issuer", sa.Text(), nullable=False),
        sa.Column("purpose", sa.Text(), nullable=False),
        sa.Column("return_path", sa.Text(), nullable=False),
        sa.Column("invitation_id", sa.Uuid(), nullable=True),
        sa.Column("initiating_session_id", sa.Uuid(), nullable=True),
        sa.Column("initiating_person_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_sign_in_transactions"),
        sa.ForeignKeyConstraint(
            ["invitation_id"],
            ["invitations.id"],
            ondelete="RESTRICT",
            name="fk_sign_in_transactions_invitation_id_invitations",
        ),
        sa.ForeignKeyConstraint(
            ["initiating_session_id"],
            ["sessions.id"],
            ondelete="RESTRICT",
            name="fk_sign_in_transactions_initiating_session_id_sessions",
        ),
        sa.ForeignKeyConstraint(
            ["initiating_person_id"],
            ["people.id"],
            ondelete="RESTRICT",
            name="fk_sign_in_transactions_initiating_person_id_people",
        ),
        sa.UniqueConstraint("state_hash", name="uq_sign_in_transactions_state_hash"),
        sa.UniqueConstraint("cookie_token_hash", name="uq_sign_in_transactions_cookie_token_hash"),
        sa.CheckConstraint("octet_length(state_hash) = 32", name="state_hash_sha256"),
        sa.CheckConstraint("octet_length(cookie_token_hash) = 32", name="cookie_token_hash_sha256"),
        sa.CheckConstraint("btrim(nonce) <> ''", name="nonce_non_blank"),
        sa.CheckConstraint("btrim(code_verifier) <> ''", name="code_verifier_non_blank"),
        sa.CheckConstraint("provider IN ('google', 'entra', 'local_mock')", name="provider"),
        sa.CheckConstraint(
            "btrim(issuer) <> '' AND issuer ~ '^https?://[^[:space:]]+$'",
            name="issuer_canonical_url",
        ),
        sa.CheckConstraint("purpose IN ('sign-in', 'redeem', 'link')", name="purpose"),
        sa.CheckConstraint(
            "return_path ~ '^/' AND length(return_path) <= 512",
            name="return_path_relative",
        ),
        sa.CheckConstraint(
            "((purpose = 'sign-in' AND invitation_id IS NULL"
            " AND initiating_session_id IS NULL AND initiating_person_id IS NULL)"
            " OR (purpose = 'redeem' AND invitation_id IS NOT NULL"
            " AND initiating_session_id IS NULL AND initiating_person_id IS NULL)"
            " OR (purpose = 'link' AND invitation_id IS NULL"
            " AND initiating_session_id IS NOT NULL AND initiating_person_id IS NOT NULL))"
            " IS TRUE",
            name="purpose_fields",
        ),
        sa.CheckConstraint("expires_at > created_at", name="expires_after_created"),
        sa.CheckConstraint(
            "expires_at <= created_at + interval '15 minutes'",
            name="max_lifetime",
        ),
        sa.CheckConstraint(
            "consumed_at IS NULL OR consumed_at >= created_at",
            name="consumed_after_created",
        ),
    )
    op.create_index("ix_sign_in_transactions_expires_at", "sign_in_transactions", ["expires_at"])


def _enable_rls_and_policies() -> None:
    ddl.force_row_level_security(*AUTH_TABLES)
    for table in AUTH_TABLES:
        op.execute(
            f"CREATE POLICY auth_definer_select ON public.{table}"
            " FOR SELECT TO roadmaps_auth_definer USING (true)"
        )
        op.execute(
            f"CREATE POLICY auth_definer_insert ON public.{table}"
            " FOR INSERT TO roadmaps_auth_definer WITH CHECK (true)"
        )
        op.execute(
            f"CREATE POLICY auth_definer_update ON public.{table}"
            " FOR UPDATE TO roadmaps_auth_definer USING (true) WITH CHECK (true)"
        )
        op.execute(
            f"CREATE POLICY auth_definer_delete ON public.{table}"
            " FOR DELETE TO roadmaps_auth_definer USING (true)"
        )

    for table in ("people", "identities"):
        op.execute(
            f"CREATE POLICY auth_definer_select ON public.{table}"
            " FOR SELECT TO roadmaps_auth_definer USING (true)"
        )
        op.execute(
            f"CREATE POLICY auth_definer_update ON public.{table}"
            " FOR UPDATE TO roadmaps_auth_definer USING (true) WITH CHECK (true)"
        )

    # Read-only person_select RLS on roles and role_permissions when app.tenant_id is unset (D7).
    op.execute("""
        CREATE POLICY person_select ON public.roles
        FOR SELECT USING (
            NULLIF(current_setting('app.tenant_id', true), '') IS NULL
            AND EXISTS (
                SELECT 1 FROM public.memberships AS m
                WHERE m.tenant_id = roles.tenant_id
                  AND m.role_id = roles.id
                  AND m.person_id = NULLIF(current_setting('app.person_id', true), '')::uuid
                  AND m.ended_at IS NULL
            )
        )
    """)
    op.execute("""
        CREATE POLICY person_select ON public.role_permissions
        FOR SELECT USING (
            NULLIF(current_setting('app.tenant_id', true), '') IS NULL
            AND EXISTS (
                SELECT 1 FROM public.memberships AS m
                WHERE m.tenant_id = role_permissions.tenant_id
                  AND m.role_id = role_permissions.role_id
                  AND m.person_id = NULLIF(current_setting('app.person_id', true), '')::uuid
                  AND m.ended_at IS NULL
            )
        )
    """)


def _grant_table_privileges() -> None:
    # roadmaps_app holds ZERO direct privileges on sessions or sign_in_transactions.
    op.execute(
        "GRANT SELECT, INSERT, UPDATE, DELETE ON public.sessions, public.sign_in_transactions"
        " TO roadmaps_auth_definer"
    )
    op.execute("GRANT SELECT ON public.people, public.identities TO roadmaps_auth_definer")
    op.execute("GRANT UPDATE (display_name, updated_at) ON public.people TO roadmaps_auth_definer")
    op.execute(
        "GRANT UPDATE (email, last_sign_in_at, updated_at)"
        " ON public.identities TO roadmaps_auth_definer"
    )


def _create_auth_definer_routines() -> None:
    ddl.create_routines(revision)

    app_routines = (
        (
            "public.create_sign_in_transaction("
            "bytea, bytea, text, text, text, text, text, text, uuid, uuid, uuid, integer)"
        ),
        "public.consume_sign_in_transaction(bytea, bytea[], text, text)",
        "public.lookup_sign_in_identity(text, text)",
        "public.create_session(bytea, uuid, uuid, text, text, text)",
        "public.lookup_session(bytea)",
        "public.touch_session_activity(bytea)",
        "public.extend_session(uuid)",
        "public.revoke_session(uuid)",
        "public.revoke_all_person_sessions()",
    )
    purge_routines = (
        "public.purge_expired_sign_in_transactions()",
        "public.purge_ended_sessions()",
    )

    ddl.revoke_from_public(*app_routines, *purge_routines)
    for routine in app_routines:
        op.execute(f"GRANT EXECUTE ON FUNCTION {routine} TO roadmaps_app")
    for routine in purge_routines:
        op.execute(f"GRANT EXECUTE ON FUNCTION {routine} TO roadmaps_purge")

    # Transfer ownership to roadmaps_auth_definer and immediately revoke temporary schema CREATE.
    ddl.hand_over("roadmaps_auth_definer", *app_routines, *purge_routines)


def upgrade() -> None:
    _create_auth_tables()
    _enable_rls_and_policies()
    _grant_table_privileges()
    _create_auth_definer_routines()


def downgrade() -> None:
    raise UpgradeOnlyError
