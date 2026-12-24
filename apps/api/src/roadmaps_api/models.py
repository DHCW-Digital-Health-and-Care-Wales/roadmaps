"""SQLAlchemy models for tenancy, people, identities, access, lists, roadmaps and history.

Every constraint and index takes its name from `NAMING_CONVENTION` (ADR-017 _Schema
conventions_, STY-091 D18), and every relationship uses `lazy="raise"`. `SoftEndMixin`
marks tables whose rows soft-end via `ended_at` and are filtered by default in
`database.create_sessions` (STY-103 D8, D11).
"""

from datetime import date, datetime
from typing import Any, Final
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    LargeBinary,
    MetaData,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, deferred, mapped_column, relationship

from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS

NAMING_CONVENTION: Final = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}

UUIDV7_DEFAULT: Final = text("uuidv7()")
EMPTY_JSON_OBJECT: Final = text("'{}'::jsonb")
XID_DEFAULT: Final = text("pg_current_xact_id()::text")


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


class SoftEndMixin:
    """Marks a tenant-owned model that soft-ends rows via `ended_at` (STY-103 D8, D11).

    ORM selects through `create_sessions` automatically add `ended_at IS NULL` unless the
    statement sets `.execution_options(include_ended=True)`.
    """

    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


def _max_length(column: str, bound: int, *, nullable: bool = False) -> CheckConstraint:
    """`<column>_max_length`: at most `bound` code points, as `char_length` counts them.

    Every `text` column carries a bound (STY-130 D5, CHO-076). A CHECK passes NULL either
    way; a nullable column's bound spells it out (`col IS NULL OR …`), the form the schema
    suite's unbounded-`text` guard reads beside the list tables'.
    """
    check = f"char_length({column}) <= {bound}"
    return CheckConstraint(
        f"{column} IS NULL OR {check}" if nullable else check, name=f"{column}_max_length"
    )


# Text bounds, in code points (CHO-076): an OIDC subject, email and display name as the
# providers bound them, references a platform job or the system writes, and the short
# identifiers (an audit action, a permission, a table or column name) the code writes.
TENANT_NAME_MAX_LENGTH: Final = 300
DISPLAY_NAME_MAX_LENGTH: Final = 256
ISSUER_MAX_LENGTH: Final = 2048
SUBJECT_MAX_LENGTH: Final = 255
EMAIL_MAX_LENGTH: Final = 320
SIGN_IN_SECRET_MAX_LENGTH: Final = 256
ROLE_NAME_MAX_LENGTH: Final = 100
IDENTIFIER_MAX_LENGTH: Final = 64
ACTOR_REF_MAX_LENGTH: Final = 256
NOTE_MAX_LENGTH: Final = 1000
IDEMPOTENCY_KEY_MAX_LENGTH: Final = 128
XID_MAX_LENGTH: Final = 32

TENANT_SLUG_MIN_LENGTH: Final = 2
TENANT_SLUG_MAX_LENGTH: Final = 63
TENANT_SLUG_PATTERN: Final = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
# The first path segments of the editor's own routes, and the API's: no tenant takes one,
# or `/#/<slug>/…` would open that page. A new root route in `apps/editor/src/routes/`
# joins them, in a revision that replaces the constraint (STY-104 D5, D13;
# `build/reserved-tenant-slugs.test.ts`).
RESERVED_TENANT_SLUGS: Final = (
    "account",
    "api",
    "auth",
    "families",
    "invitations",
    "roadmaps",
    "sign-in",
)


class Tenant(Base):
    __tablename__ = "tenants"
    __table_args__ = (
        UniqueConstraint("slug", name="uq_tenants_slug"),
        CheckConstraint(
            f"length(slug) >= {TENANT_SLUG_MIN_LENGTH} AND length(slug) <= {TENANT_SLUG_MAX_LENGTH}"
            f" AND slug ~ '{TENANT_SLUG_PATTERN}'",
            name="slug_format",
        ),
        CheckConstraint(
            f"slug NOT IN ({', '.join(f"'{slug}'" for slug in RESERVED_TENANT_SLUGS)})",
            name="slug_not_reserved",
        ),
        CheckConstraint("btrim(name_en) <> ''", name="name_en_non_blank"),
        CheckConstraint("name_cy IS NULL OR btrim(name_cy) <> ''", name="name_cy_non_blank"),
        _max_length("name_en", TENANT_NAME_MAX_LENGTH),
        _max_length("name_cy", TENANT_NAME_MAX_LENGTH, nullable=True),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    slug: Mapped[str] = mapped_column(Text, nullable=False)
    name_en: Mapped[str] = mapped_column(Text, nullable=False)
    name_cy: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    scopes: Mapped[list[TenantScope]] = relationship(back_populates="tenant", lazy="raise")
    roles: Mapped[list[Role]] = relationship(back_populates="tenant", lazy="raise")
    memberships: Mapped[list[Membership]] = relationship(back_populates="tenant", lazy="raise")


class Person(Base):
    __tablename__ = "people"
    __table_args__ = (
        CheckConstraint("btrim(display_name) <> ''", name="display_name_non_blank"),
        _max_length("display_name", DISPLAY_NAME_MAX_LENGTH),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    display_name: Mapped[str] = mapped_column(Text, nullable=False)
    disabled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    identities: Mapped[list[Identity]] = relationship(back_populates="person", lazy="raise")
    memberships: Mapped[list[Membership]] = relationship(back_populates="person", lazy="raise")


class Identity(Base):
    __tablename__ = "identities"
    __table_args__ = (
        UniqueConstraint("issuer", "subject", name="uq_identities_issuer_subject"),
        UniqueConstraint("person_id", "issuer", name="uq_identities_person_id_issuer"),
        CheckConstraint(
            "btrim(issuer) <> '' AND issuer ~ '^https?://[^[:space:]]+$'",
            name="issuer_canonical_url",
        ),
        CheckConstraint("btrim(subject) <> ''", name="subject_non_blank"),
        CheckConstraint("btrim(email) <> ''", name="email_non_blank"),
        _max_length("issuer", ISSUER_MAX_LENGTH),
        _max_length("subject", SUBJECT_MAX_LENGTH),
        _max_length("email", EMAIL_MAX_LENGTH),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    person_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("people.id", ondelete="RESTRICT", name="fk_identities_person_id_people"),
        nullable=False,
    )
    issuer: Mapped[str] = mapped_column(Text, nullable=False)
    subject: Mapped[str] = mapped_column(Text, nullable=False)
    email: Mapped[str] = mapped_column(Text, nullable=False)
    last_sign_in_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    linked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    person: Mapped[Person] = relationship(back_populates="identities", lazy="raise")


class PlatformAuditLog(Base):
    __tablename__ = "platform_audit_log"
    __table_args__ = (
        CheckConstraint("action ~ '^[a-z][a-z0-9_]*\\.[a-z][a-z0-9_]*$'", name="action_format"),
        CheckConstraint("actor_kind IN ('person', 'platform_job', 'system')", name="actor_kind"),
        CheckConstraint(
            "((actor_kind = 'person' AND actor_person_id IS NOT NULL AND actor_ref IS NULL)"
            " OR (actor_kind IN ('platform_job', 'system')"
            " AND actor_person_id IS NULL AND actor_ref IS NOT NULL AND btrim(actor_ref) <> ''))"
            " IS TRUE",
            name="actor_exclusive",
        ),
        CheckConstraint("target_type ~ '^[a-z][a-z0-9_]*$'", name="target_type_format"),
        CheckConstraint("reason IS NULL OR btrim(reason) <> ''", name="reason_non_blank"),
        CheckConstraint("jsonb_typeof(details) = 'object'", name="details_object"),
        _max_length("action", IDENTIFIER_MAX_LENGTH),
        _max_length("actor_ref", ACTOR_REF_MAX_LENGTH, nullable=True),
        _max_length("target_type", IDENTIFIER_MAX_LENGTH),
        _max_length("reason", NOTE_MAX_LENGTH, nullable=True),
        Index("ix_platform_audit_log_occurred_at", "occurred_at"),
        Index("ix_platform_audit_log_target", "target_type", "target_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    action: Mapped[str] = mapped_column(Text, nullable=False)
    actor_kind: Mapped[str] = mapped_column(Text, nullable=False)
    actor_person_id: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey(
            "people.id",
            ondelete="RESTRICT",
            name="fk_platform_audit_log_actor_person_id_people",
        ),
        nullable=True,
    )
    actor_ref: Mapped[str | None] = mapped_column(Text, nullable=True)
    target_type: Mapped[str] = mapped_column(Text, nullable=False)
    target_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    details: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=EMPTY_JSON_OBJECT
    )


class TenantScope(Base):
    __tablename__ = "tenant_scopes"
    __table_args__ = (
        CheckConstraint("scope IN ('access', 'lists')", name="scope"),
        CheckConstraint("revision >= 0", name="revision_non_negative"),
    )

    tenant_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("tenants.id", ondelete="RESTRICT", name="fk_tenant_scopes_tenant_id_tenants"),
        primary_key=True,
    )
    scope: Mapped[str] = mapped_column(Text, primary_key=True)
    revision: Mapped[int] = mapped_column(BigInteger, nullable=False, server_default=text("0"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    tenant: Mapped[Tenant] = relationship(back_populates="scopes", lazy="raise")


class Role(Base):
    __tablename__ = "roles"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_roles_tenant_id_id"),
        UniqueConstraint("tenant_id", "name", name="uq_roles_tenant_id_name"),
        Index(
            "uq_roles_tenant_id_system_key",
            "tenant_id",
            "system_key",
            unique=True,
            postgresql_where=text("system_key IS NOT NULL"),
        ),
        CheckConstraint("btrim(name) <> ''", name="name_non_blank"),
        _max_length("name", ROLE_NAME_MAX_LENGTH),
        CheckConstraint(
            "system_key IS NULL OR system_key IN ('admin', 'product_lead', 'viewer')",
            name="system_key",
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    tenant_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("tenants.id", ondelete="RESTRICT", name="fk_roles_tenant_id_tenants"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    system_key: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    tenant: Mapped[Tenant] = relationship(back_populates="roles", lazy="raise")
    permissions: Mapped[list[RolePermission]] = relationship(
        back_populates="role",
        lazy="raise",
        overlaps="role",
    )


class RolePermission(Base):
    __tablename__ = "role_permissions"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_role_permissions_tenant_id_id"),
        UniqueConstraint(
            "tenant_id",
            "role_id",
            "permission",
            name="uq_role_permissions_tenant_id_role_id_permission",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "role_id"],
            ["roles.tenant_id", "roles.id"],
            ondelete="CASCADE",
            name="fk_role_permissions_tenant_id_role_id_roles",
        ),
        CheckConstraint(
            "permission ~ '^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$'",
            name="permission_format",
        ),
        _max_length("permission", IDENTIFIER_MAX_LENGTH),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    tenant_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey(
            "tenants.id",
            ondelete="RESTRICT",
            name="fk_role_permissions_tenant_id_tenants",
        ),
        nullable=False,
    )
    role_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    permission: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    role: Mapped[Role] = relationship(
        back_populates="permissions",
        lazy="raise",
        overlaps="permissions",
    )


class Membership(SoftEndMixin, Base):
    __tablename__ = "memberships"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_memberships_tenant_id_id"),
        ForeignKeyConstraint(
            ["tenant_id", "role_id"],
            ["roles.tenant_id", "roles.id"],
            ondelete="RESTRICT",
            name="fk_memberships_tenant_id_role_id_roles",
        ),
        Index(
            "uq_memberships_tenant_id_person_id_active",
            "tenant_id",
            "person_id",
            unique=True,
            postgresql_where=text("ended_at IS NULL"),
        ),
        Index(
            "ix_memberships_person_id_active",
            "person_id",
            postgresql_where=text("ended_at IS NULL"),
        ),
        Index("ix_memberships_tenant_id_person_id", "tenant_id", "person_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    tenant_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("tenants.id", ondelete="RESTRICT", name="fk_memberships_tenant_id_tenants"),
        nullable=False,
    )
    person_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("people.id", ondelete="RESTRICT", name="fk_memberships_person_id_people"),
        nullable=False,
    )
    role_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    tenant: Mapped[Tenant] = relationship(
        back_populates="memberships", lazy="raise", overlaps="role"
    )
    person: Mapped[Person] = relationship(back_populates="memberships", lazy="raise")
    role: Mapped[Role] = relationship(lazy="raise", overlaps="memberships,tenant")


class Invitation(Base):
    __tablename__ = "invitations"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_invitations_tenant_id_id"),
        UniqueConstraint("token_hash", name="uq_invitations_token_hash"),
        ForeignKeyConstraint(
            ["tenant_id", "role_id"],
            ["roles.tenant_id", "roles.id"],
            ondelete="RESTRICT",
            name="fk_invitations_tenant_id_role_id_roles",
        ),
        CheckConstraint("btrim(email) <> ''", name="email_non_blank"),
        _max_length("email", EMAIL_MAX_LENGTH),
        _max_length("issued_by_platform_execution_id", ACTOR_REF_MAX_LENGTH, nullable=True),
        _max_length("revoked_by_platform_execution_id", ACTOR_REF_MAX_LENGTH, nullable=True),
        CheckConstraint("provider IN ('google', 'entra', 'local_mock')", name="provider"),
        CheckConstraint("octet_length(token_hash) = 32", name="token_hash_sha256"),
        CheckConstraint("invited_by_kind IN ('person', 'platform_job')", name="invited_by_kind"),
        CheckConstraint(
            "((invited_by_kind = 'person' AND invited_by_person_id IS NOT NULL"
            " AND issued_by_platform_execution_id IS NULL)"
            " OR (invited_by_kind = 'platform_job' AND invited_by_person_id IS NULL"
            " AND issued_by_platform_execution_id IS NOT NULL"
            " AND btrim(issued_by_platform_execution_id) <> '')) IS TRUE",
            name="inviter_exclusive",
        ),
        CheckConstraint(
            "revoked_by_kind IS NULL OR revoked_by_kind IN ('person', 'platform_job')",
            name="revoked_by_kind",
        ),
        CheckConstraint(
            "((revoked_at IS NULL AND revoked_by_kind IS NULL"
            " AND revoked_by_person_id IS NULL AND revoked_by_platform_execution_id IS NULL)"
            " OR (revoked_at IS NOT NULL AND revoked_by_kind IS NOT NULL"
            " AND revoked_by_kind = 'person'"
            " AND revoked_by_person_id IS NOT NULL AND revoked_by_platform_execution_id IS NULL)"
            " OR (revoked_at IS NOT NULL AND revoked_by_kind IS NOT NULL"
            " AND revoked_by_kind = 'platform_job'"
            " AND revoked_by_person_id IS NULL AND revoked_by_platform_execution_id IS NOT NULL"
            " AND btrim(revoked_by_platform_execution_id) <> '')) IS TRUE",
            name="revoker_exclusive",
        ),
        CheckConstraint(
            "((redeemed_at IS NULL AND redeemed_by_person_id IS NULL)"
            " OR (redeemed_at IS NOT NULL AND redeemed_by_person_id IS NOT NULL)) IS TRUE",
            name="redemption_pair",
        ),
        CheckConstraint(
            "NOT (revoked_at IS NOT NULL AND redeemed_at IS NOT NULL)",
            name="not_revoked_and_redeemed",
        ),
        CheckConstraint("expires_at > created_at", name="expires_after_created"),
        CheckConstraint(
            "revoked_at IS NULL OR revoked_at >= created_at", name="revoked_after_created"
        ),
        CheckConstraint(
            "expires_at <= created_at + interval '7 days 5 minutes'",
            name="max_lifetime",
        ),
        Index("ix_invitations_tenant_id_expires_at", "tenant_id", "expires_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    tenant_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("tenants.id", ondelete="RESTRICT", name="fk_invitations_tenant_id_tenants"),
        nullable=False,
    )
    email: Mapped[str] = mapped_column(Text, nullable=False)
    provider: Mapped[str] = mapped_column(Text, nullable=False)
    role_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    token_hash: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    invited_by_kind: Mapped[str] = mapped_column(Text, nullable=False)
    invited_by_person_id: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey(
            "people.id",
            ondelete="RESTRICT",
            name="fk_invitations_invited_by_person_id_people",
        ),
        nullable=True,
    )
    issued_by_platform_execution_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_by_kind: Mapped[str | None] = mapped_column(Text, nullable=True)
    revoked_by_person_id: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey(
            "people.id",
            ondelete="RESTRICT",
            name="fk_invitations_revoked_by_person_id_people",
        ),
        nullable=True,
    )
    revoked_by_platform_execution_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    redeemed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    redeemed_by_person_id: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey(
            "people.id",
            ondelete="RESTRICT",
            name="fk_invitations_redeemed_by_person_id_people",
        ),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    role: Mapped[Role] = relationship(lazy="raise")


class ChangeSet(Base):
    __tablename__ = "change_sets"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_change_sets_tenant_id_id"),
        UniqueConstraint(
            "tenant_id", "idempotency_key", name="uq_change_sets_tenant_id_idempotency_key"
        ),
        CheckConstraint("scope IN ('access', 'lists', 'roadmap')", name="scope"),
        CheckConstraint(
            "((scope IN ('access', 'lists') AND scope_id IS NULL)"
            " OR (scope = 'roadmap' AND scope_id IS NOT NULL)) IS TRUE",
            name="scope_id_matches_scope",
        ),
        CheckConstraint(
            "kind IN ('access_change', 'list_change', 'create', 'save', 'discard', 'restore',"
            " 'retire', 'reinstate', 'publish', 'unpublish', 'import', 'migration', 'redaction')",
            name="kind",
        ),
        CheckConstraint("actor_kind IN ('person', 'platform_job', 'system')", name="actor_kind"),
        CheckConstraint(
            "((actor_kind = 'person' AND actor_person_id IS NOT NULL AND actor_ref IS NULL)"
            " OR (actor_kind IN ('platform_job', 'system')"
            " AND actor_person_id IS NULL AND actor_ref IS NOT NULL AND btrim(actor_ref) <> ''))"
            " IS TRUE",
            name="actor_exclusive",
        ),
        CheckConstraint("base_revision >= 0", name="base_revision_non_negative"),
        CheckConstraint("revision = base_revision + 1", name="revision_increments_by_one"),
        CheckConstraint("btrim(idempotency_key) <> ''", name="idempotency_key_non_blank"),
        CheckConstraint("octet_length(request_hash) = 32", name="request_hash_sha256"),
        CheckConstraint("note IS NULL OR btrim(note) <> ''", name="note_non_blank"),
        _max_length("actor_ref", ACTOR_REF_MAX_LENGTH, nullable=True),
        _max_length("idempotency_key", IDEMPOTENCY_KEY_MAX_LENGTH),
        _max_length("note", NOTE_MAX_LENGTH, nullable=True),
        _max_length("opened_xid", XID_MAX_LENGTH),
        Index("ix_change_sets_opened_xid", "opened_xid"),
        Index("ix_change_sets_tenant_id_scope_revision", "tenant_id", "scope", "revision"),
        # One change set per revision of a roadmap (STY-116 D11).
        Index(
            "uq_change_sets_roadmap_revision",
            "tenant_id",
            "scope_id",
            "revision",
            unique=True,
            postgresql_where=text("scope = 'roadmap'"),
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    tenant_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("tenants.id", ondelete="RESTRICT", name="fk_change_sets_tenant_id_tenants"),
        nullable=False,
    )
    scope: Mapped[str] = mapped_column(Text, nullable=False)
    scope_id: Mapped[UUID | None] = mapped_column(Uuid, nullable=True)
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    actor_kind: Mapped[str] = mapped_column(Text, nullable=False)
    actor_person_id: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey(
            "people.id",
            ondelete="RESTRICT",
            name="fk_change_sets_actor_person_id_people",
        ),
        nullable=True,
    )
    actor_ref: Mapped[str | None] = mapped_column(Text, nullable=True)
    base_revision: Mapped[int] = mapped_column(BigInteger, nullable=False)
    revision: Mapped[int] = mapped_column(BigInteger, nullable=False)
    idempotency_key: Mapped[str] = mapped_column(Text, nullable=False)
    request_hash: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    batch_ref: Mapped[UUID | None] = mapped_column(Uuid, nullable=True)
    opened_xid: Mapped[str] = mapped_column(Text, nullable=False, server_default=XID_DEFAULT)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    summaries: Mapped[list[ChangeSummary]] = relationship(
        back_populates="change_set",
        lazy="raise",
        overlaps="change_set",
    )


class ChangeSummary(Base):
    __tablename__ = "change_summaries"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_change_summaries_tenant_id_id"),
        ForeignKeyConstraint(
            ["tenant_id", "change_set_id"],
            ["change_sets.tenant_id", "change_sets.id"],
            ondelete="RESTRICT",
            name="fk_change_summaries_tenant_id_change_set_id_change_sets",
        ),
        CheckConstraint("entity_type ~ '^[a-z][a-z0-9_]*$'", name="entity_type_format"),
        CheckConstraint("action IN ('added', 'changed', 'removed')", name="action"),
        CheckConstraint(
            "((action = 'added' AND field IS NULL AND old_value IS NULL AND new_value IS NOT NULL)"
            " OR (action = 'removed' AND field IS NULL"
            " AND old_value IS NOT NULL AND new_value IS NULL)"
            " OR (action = 'changed' AND field IS NOT NULL AND btrim(field) <> '')) IS TRUE",
            name="action_payload",
        ),
        _max_length("entity_type", IDENTIFIER_MAX_LENGTH),
        _max_length("field", IDENTIFIER_MAX_LENGTH, nullable=True),
        Index("ix_change_summaries_tenant_id_change_set_id", "tenant_id", "change_set_id"),
        Index("ix_change_summaries_tenant_id_entity", "tenant_id", "entity_type", "entity_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    tenant_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey(
            "tenants.id",
            ondelete="RESTRICT",
            name="fk_change_summaries_tenant_id_tenants",
        ),
        nullable=False,
    )
    change_set_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    entity_type: Mapped[str] = mapped_column(Text, nullable=False)
    entity_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    action: Mapped[str] = mapped_column(Text, nullable=False)
    field: Mapped[str | None] = mapped_column(Text, nullable=True)
    old_value: Mapped[Any | None] = mapped_column(JSONB, nullable=True)
    new_value: Mapped[Any | None] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    change_set: Mapped[ChangeSet] = relationship(
        back_populates="summaries",
        lazy="raise",
        overlaps="summaries",
    )


class ChangeSetSignoff(Base):
    """Append-only sign-off row written exclusively by `roadmaps_history_definer` (ADR-015)."""

    __tablename__ = "change_set_signoffs"
    __table_args__ = (
        ForeignKeyConstraint(
            ["tenant_id", "change_set_id"],
            ["change_sets.tenant_id", "change_sets.id"],
            ondelete="RESTRICT",
            name="fk_change_set_signoffs_tenant_id_change_set_id_change_sets",
        ),
        _max_length("signed_off_xid", XID_MAX_LENGTH),
        Index("ix_change_set_signoffs_signed_off_xid", "signed_off_xid"),
    )

    tenant_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey(
            "tenants.id",
            ondelete="RESTRICT",
            name="fk_change_set_signoffs_tenant_id_tenants",
        ),
        primary_key=True,
    )
    change_set_id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    signed_off_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    signed_off_xid: Mapped[str] = mapped_column(Text, nullable=False, server_default=XID_DEFAULT)


class Snapshot(Base):
    """A scope's content as one change set left it, built by its sign-off (ADR-015 _History_).

    Append-only: written only by `roadmaps_history_definer`'s sign-off routines, at most one
    per change set, and never updated, deleted or truncated (STY-127 S1). A `'roadmap'`
    snapshot names its family and category by key and records the tenant's lists
    revision it was written against. A `'lists'` snapshot holds every family, category and
    organisation and no tag; a change set that wrote tags alone, or nothing, stores none
    (CHO-134).
    """

    __tablename__ = "snapshots"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_snapshots_tenant_id_id"),
        UniqueConstraint("tenant_id", "change_set_id", name="uq_snapshots_tenant_id_change_set_id"),
        # What a publication's snapshot key refers to, so it pins its own roadmap's (STY-140).
        UniqueConstraint("tenant_id", "scope_id", "id", name="uq_snapshots_tenant_id_scope_id_id"),
        ForeignKeyConstraint(
            ["tenant_id", "change_set_id"],
            ["change_sets.tenant_id", "change_sets.id"],
            ondelete="RESTRICT",
            name="fk_snapshots_tenant_id_change_set_id_change_sets",
        ),
        CheckConstraint("scope IN ('lists', 'roadmap')", name="scope"),
        CheckConstraint(
            "((scope = 'lists' AND scope_id IS NULL AND lists_revision IS NULL)"
            " OR (scope = 'roadmap' AND scope_id IS NOT NULL AND lists_revision IS NOT NULL"
            " AND lists_revision >= 0)) IS TRUE",
            name="scope_fields_match_scope",
        ),
        CheckConstraint("schema_version >= 1", name="schema_version_positive"),
        CheckConstraint("jsonb_typeof(content) = 'object'", name="content_object"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    tenant_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("tenants.id", ondelete="RESTRICT", name="fk_snapshots_tenant_id_tenants"),
        nullable=False,
    )
    change_set_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    scope: Mapped[str] = mapped_column(Text, nullable=False)
    scope_id: Mapped[UUID | None] = mapped_column(Uuid, nullable=True)
    schema_version: Mapped[int] = mapped_column(Integer, nullable=False)
    lists_revision: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    content: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class _TenantListEntry:
    """The columns a tenant list's entry shares: bilingual name, retirement (STY-115 S1).

    An entry is retired, never deleted; its English name stays reserved within its tenant
    across active and retired entries (ADR-015 Option 31, STY-115 D3).
    """

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    # Named by `NAMING_CONVENTION` per table: `fk_<table>_tenant_id_tenants`.
    tenant_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("tenants.id", ondelete="RESTRICT"), nullable=False
    )
    name_en: Mapped[str] = mapped_column(Text, nullable=False)
    name_cy: Mapped[str | None] = mapped_column(Text, nullable=True)
    retired_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


# Each list's name bound, in code points, as the database counts them (STY-130 D2).
LIST_NAME_MAX_LENGTH: Final = 300
TAG_NAME_MAX_LENGTH: Final = 100
ORGANISATION_ABBREVIATION_MAX_LENGTH: Final = 32
ORGANISATION_SHORT_NAME_MAX_LENGTH: Final = 100


def _tenant_list_table_args(
    table: str, *, name_max_length: int
) -> tuple[UniqueConstraint | CheckConstraint | Index, ...]:
    return (
        UniqueConstraint("tenant_id", "id", name=f"uq_{table}_tenant_id_id"),
        CheckConstraint("btrim(name_en) <> ''", name="name_en_non_blank"),
        CheckConstraint("name_cy IS NULL OR btrim(name_cy) <> ''", name="name_cy_non_blank"),
        _max_length("name_en", name_max_length),
        _max_length("name_cy", name_max_length, nullable=True),
        Index(
            f"uq_{table}_tenant_id_name_en_key",
            "tenant_id",
            text("lower(btrim(name_en))"),
            unique=True,
        ),
    )


# A category's or organisation's key, the public site's stable name for it (STY-157 D8,
# DEF-065 D1).
LIST_KEY_PATTERN: Final = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
LIST_KEY_MAX_LENGTH: Final = 64


def _list_key_table_args(table: str) -> tuple[UniqueConstraint | CheckConstraint, ...]:
    return (
        UniqueConstraint("tenant_id", "key", name=f"uq_{table}_tenant_id_key"),
        CheckConstraint(f"key ~ '{LIST_KEY_PATTERN}'", name="key_format"),
        _max_length("key", LIST_KEY_MAX_LENGTH),
    )


def _optional_bilingual_checks(max_lengths: dict[str, int]) -> tuple[CheckConstraint, ...]:
    """Each optional bilingual field's checks: Welsh only beside English, both bounded."""
    return tuple(
        check
        for field, bound in max_lengths.items()
        for check in (
            CheckConstraint(
                f"{field}_en IS NULL OR btrim({field}_en) <> ''", name=f"{field}_en_non_blank"
            ),
            CheckConstraint(
                f"{field}_cy IS NULL OR ({field}_en IS NOT NULL AND btrim({field}_cy) <> '')",
                name=f"{field}_cy_needs_en",
            ),
            _max_length(f"{field}_en", bound, nullable=True),
            _max_length(f"{field}_cy", bound, nullable=True),
        )
    )


FAMILY_COLOUR_PATTERN: Final = "^#[0-9a-f]{6}$"


class Family(_TenantListEntry, Base):
    """A tenant's product family, with one `#rrggbb` colour (ADR-013, ADR-015)."""

    __tablename__ = "families"
    __table_args__ = (
        *_tenant_list_table_args("families", name_max_length=LIST_NAME_MAX_LENGTH),
        CheckConstraint(f"colour ~ '{FAMILY_COLOUR_PATTERN}'", name="colour_format"),
    )

    colour: Mapped[str] = mapped_column(Text, nullable=False)


class Category(_TenantListEntry, Base):
    """A tenant's category, an area of care a roadmap belongs to (ADR-015).

    Its `key`, derived once from its English name, is unique within its tenant across
    active and retired categories and never changes on a rename; `position` orders the
    public site's landing page (STY-157 D8).
    """

    __tablename__ = "categories"
    __table_args__ = (
        *_tenant_list_table_args("categories", name_max_length=LIST_NAME_MAX_LENGTH),
        *_list_key_table_args("categories"),
        CheckConstraint("position >= 1", name="position_positive"),
    )

    key: Mapped[str] = mapped_column(Text, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)


class Organisation(_TenantListEntry, Base):
    """A tenant's organisation an item is for, All Wales `national` (ADR-014, STY-130).

    Its `key` is unique within its tenant across active and retired organisations and
    never changes, so the public site's filter addresses keep working (DEF-065 D1). Its
    optional abbreviation is reserved, folded, across the same rows as each language
    shows it, so Welsh falls back to English, and no two organisations read alike on an
    English or a Welsh screen (STY-272 S3); one organisation may use the same in both. Its
    short name need not be unique, nor is one organisation alone national (STY-130 D2).
    """

    __tablename__ = "organisations"
    __table_args__ = (
        *_tenant_list_table_args("organisations", name_max_length=LIST_NAME_MAX_LENGTH),
        *_list_key_table_args("organisations"),
        *_optional_bilingual_checks({"abbreviation": ORGANISATION_ABBREVIATION_MAX_LENGTH}),
        CheckConstraint("btrim(short_name_en) <> ''", name="short_name_en_non_blank"),
        CheckConstraint(
            "short_name_cy IS NULL OR btrim(short_name_cy) <> ''", name="short_name_cy_non_blank"
        ),
        _max_length("short_name_en", ORGANISATION_SHORT_NAME_MAX_LENGTH),
        _max_length("short_name_cy", ORGANISATION_SHORT_NAME_MAX_LENGTH, nullable=True),
        Index(
            "uq_organisations_tenant_id_abbreviation_en_key",
            "tenant_id",
            text("lower(btrim(abbreviation_en))"),
            unique=True,
            postgresql_where=text("abbreviation_en IS NOT NULL"),
        ),
        Index(
            "uq_organisations_tenant_id_abbreviation_cy_key",
            "tenant_id",
            text("lower(btrim(coalesce(abbreviation_cy, abbreviation_en)))"),
            unique=True,
            postgresql_where=text("abbreviation_en IS NOT NULL"),
        ),
    )

    key: Mapped[str] = mapped_column(Text, nullable=False)
    abbreviation_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    abbreviation_cy: Mapped[str | None] = mapped_column(Text, nullable=True)
    short_name_en: Mapped[str] = mapped_column(Text, nullable=False)
    short_name_cy: Mapped[str | None] = mapped_column(Text, nullable=True)
    national: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))


# A tag is written between commas, on one line (STY-130 D2).
TAG_NAME_FORBIDDEN_PATTERN: Final = r"[,\r\n]"


class Tag(_TenantListEntry, Base):
    """A tenant's tag, named on the items it marks; no comma or line break (STY-130)."""

    __tablename__ = "tags"
    __table_args__ = (
        *_tenant_list_table_args("tags", name_max_length=TAG_NAME_MAX_LENGTH),
        CheckConstraint(f"name_en !~ '{TAG_NAME_FORBIDDEN_PATTERN}'", name="name_en_format"),
        CheckConstraint(
            f"name_cy IS NULL OR name_cy !~ '{TAG_NAME_FORBIDDEN_PATTERN}'",
            name="name_cy_format",
        ),
    )


ROADMAP_SLUG_PATTERN: Final = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
ROADMAP_SHORT_NAME_MAX_LENGTH: Final = 100
# A slug folds each of the short name's code points to at most a few ASCII characters.
ROADMAP_SLUG_MAX_LENGTH: Final = 1000
# A title is bounded as a list's name, so one request bound (`wire.LocalisedTextRequest`)
# holds both.
ROADMAP_TITLE_MAX_LENGTH: Final = LIST_NAME_MAX_LENGTH
ROADMAP_PRODUCT_LEAD_MAX_LENGTH: Final = 200
ROADMAP_STATUS_LABEL_MAX_LENGTH: Final = 100
ROADMAP_VISION_MAX_LENGTH: Final = 2000
ROADMAP_SERVICE_DESCRIPTION_MAX_LENGTH: Final = 4000
# A roadmap's optional bilingual fields and their bounds (STY-116 S1, CHO-076).
_ROADMAP_OPTIONAL_BILINGUAL_MAX_LENGTHS: Final = {
    "status_label": ROADMAP_STATUS_LABEL_MAX_LENGTH,
    "vision": ROADMAP_VISION_MAX_LENGTH,
    "service_description": ROADMAP_SERVICE_DESCRIPTION_MAX_LENGTH,
}


class Roadmap(Base):
    """A tenant's roadmap, with its family's colour and no colour of its own (STY-116 D3).

    A roadmap is retired, never deleted; its slug stays reserved within its tenant across
    active and retired roadmaps, and neither it nor the short name changes (STY-116 D10).
    `revision` is written only by the `'roadmap'` change set that opens on it (STY-116 D6).
    Whether it is published is whether it has an active `Publication` (STY-140 S3).

    `published` is the interim column `publications` replaced, frozen until `CHO-074`
    drops it: no app statement selects, sets or returns it, and reading it raises (D5).
    A unit-of-work insert (`session.add`) still returns it with the server defaults, so
    only the seeder inserts a roadmap that way; the app uses `insert(...).values(...)`.
    """

    __tablename__ = "roadmaps"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_roadmaps_tenant_id_id"),
        UniqueConstraint("tenant_id", "slug", name="uq_roadmaps_tenant_id_slug"),
        ForeignKeyConstraint(
            ["tenant_id", "family_id"],
            ["families.tenant_id", "families.id"],
            ondelete="RESTRICT",
            name="fk_roadmaps_tenant_id_family_id_families",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "category_id"],
            ["categories.tenant_id", "categories.id"],
            ondelete="RESTRICT",
            name="fk_roadmaps_tenant_id_category_id_categories",
        ),
        CheckConstraint("btrim(short_name) <> ''", name="short_name_non_blank"),
        _max_length("short_name", ROADMAP_SHORT_NAME_MAX_LENGTH),
        CheckConstraint(f"slug ~ '{ROADMAP_SLUG_PATTERN}'", name="slug_format"),
        _max_length("slug", ROADMAP_SLUG_MAX_LENGTH),
        CheckConstraint("btrim(title_en) <> ''", name="title_en_non_blank"),
        CheckConstraint("title_cy IS NULL OR btrim(title_cy) <> ''", name="title_cy_non_blank"),
        _max_length("title_en", ROADMAP_TITLE_MAX_LENGTH),
        _max_length("title_cy", ROADMAP_TITLE_MAX_LENGTH, nullable=True),
        *_optional_bilingual_checks(_ROADMAP_OPTIONAL_BILINGUAL_MAX_LENGTHS),
        CheckConstraint(
            "product_lead IS NULL OR btrim(product_lead) <> ''", name="product_lead_non_blank"
        ),
        _max_length("product_lead", ROADMAP_PRODUCT_LEAD_MAX_LENGTH, nullable=True),
        CheckConstraint("revision >= 1", name="revision_positive"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    tenant_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("tenants.id", ondelete="RESTRICT", name="fk_roadmaps_tenant_id_tenants"),
        nullable=False,
    )
    short_name: Mapped[str] = mapped_column(Text, nullable=False)
    slug: Mapped[str] = mapped_column(Text, nullable=False)
    title_en: Mapped[str] = mapped_column(Text, nullable=False)
    title_cy: Mapped[str | None] = mapped_column(Text, nullable=True)
    published: Mapped[bool] = deferred(
        mapped_column(Boolean, nullable=False, server_default=text("false")), raiseload=True
    )
    family_id: Mapped[UUID | None] = mapped_column(Uuid, nullable=True)
    category_id: Mapped[UUID | None] = mapped_column(Uuid, nullable=True)
    status_label_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    status_label_cy: Mapped[str | None] = mapped_column(Text, nullable=True)
    product_lead: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_updated: Mapped[date | None] = mapped_column(Date, nullable=True)
    vision_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    vision_cy: Mapped[str | None] = mapped_column(Text, nullable=True)
    service_description_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    service_description_cy: Mapped[str | None] = mapped_column(Text, nullable=True)
    revision: Mapped[int] = mapped_column(BigInteger, nullable=False)
    retired_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    # Read-only: a writer sets `family_id` and `category_id`; the joins hold the tenant.
    family: Mapped[Family | None] = relationship(lazy="raise", viewonly=True)
    category: Mapped[Category | None] = relationship(lazy="raise", viewonly=True)


class RoadmapAssignment(SoftEndMixin, Base):
    """A person assigned to lead a roadmap, ended rather than deleted (STY-127 S3, D3).

    Written in an `'access'` change set. `roadmaps_app` inserts only the tenant, roadmap
    and person and updates only `ended_at` and `updated_at`, and only on an active row, so
    an ended assignment never comes back: assigning again inserts a new row.
    """

    __tablename__ = "roadmap_assignments"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_roadmap_assignments_tenant_id_id"),
        ForeignKeyConstraint(
            ["tenant_id", "roadmap_id"],
            ["roadmaps.tenant_id", "roadmaps.id"],
            ondelete="RESTRICT",
            name="fk_roadmap_assignments_tenant_id_roadmap_id_roadmaps",
        ),
        Index(
            "uq_roadmap_assignments_tenant_id_roadmap_id_person_id_active",
            "tenant_id",
            "roadmap_id",
            "person_id",
            unique=True,
            postgresql_where=text("ended_at IS NULL"),
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    tenant_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey(
            "tenants.id", ondelete="RESTRICT", name="fk_roadmap_assignments_tenant_id_tenants"
        ),
        nullable=False,
    )
    roadmap_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    person_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey(
            "people.id", ondelete="RESTRICT", name="fk_roadmap_assignments_person_id_people"
        ),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Publication(SoftEndMixin, Base):
    """A roadmap's published snapshot, ended rather than deleted (ADR-015 _Publication_).

    Inserted only by a `'publish'` change set open on its roadmap, which it names, and
    ended once, by a `'publish'`, `'unpublish'` or `'retire'` one, which it names too: its
    actors are those change sets' (STY-140 S1, S2). A roadmap has at most one active
    publication, pinning a snapshot of that roadmap alone. `roadmaps_app` inserts only
    its keys, so `published_at` is the database's `clock_timestamp()`, and has no `DELETE`.
    """

    __tablename__ = "publications"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_publications_tenant_id_id"),
        ForeignKeyConstraint(
            ["tenant_id", "roadmap_id"],
            ["roadmaps.tenant_id", "roadmaps.id"],
            ondelete="RESTRICT",
            name="fk_publications_tenant_id_roadmap_id_roadmaps",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "roadmap_id", "snapshot_id"],
            ["snapshots.tenant_id", "snapshots.scope_id", "snapshots.id"],
            ondelete="RESTRICT",
            name="fk_publications_tenant_id_snapshot_id_snapshots",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "published_by_change_set_id"],
            ["change_sets.tenant_id", "change_sets.id"],
            ondelete="RESTRICT",
            name="fk_publications_published_by_change_set_id_change_sets",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "ended_by_change_set_id"],
            ["change_sets.tenant_id", "change_sets.id"],
            ondelete="RESTRICT",
            name="fk_publications_ended_by_change_set_id_change_sets",
        ),
        CheckConstraint(
            "(ended_at IS NULL) = (ended_by_change_set_id IS NULL)", name="ended_together"
        ),
        CheckConstraint(
            "ended_at IS NULL OR ended_at >= published_at", name="ended_after_published"
        ),
        CheckConstraint(
            "ended_by_change_set_id IS NULL"
            " OR ended_by_change_set_id <> published_by_change_set_id",
            name="ended_by_another_change_set",
        ),
        Index(
            "uq_publications_tenant_id_roadmap_id_active",
            "tenant_id",
            "roadmap_id",
            unique=True,
            postgresql_where=text("ended_at IS NULL"),
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    tenant_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("tenants.id", ondelete="RESTRICT", name="fk_publications_tenant_id_tenants"),
        nullable=False,
    )
    roadmap_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    snapshot_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    published_by_change_set_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    published_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.clock_timestamp()
    )
    ended_by_change_set_id: Mapped[UUID | None] = mapped_column(Uuid, nullable=True)


_ROADMAP_ITEM_PLACEMENT_VALUES: Final = ", ".join(f"'{p}'" for p in ROADMAP_ITEM_PLACEMENTS)
# An item's title is bounded as a roadmap's, and its optional fields as the roadmap fields
# they mirror: a phase as a status label, an outcome as a vision, a description as a
# service description (STY-135 D4).
ROADMAP_ITEM_TITLE_MAX_LENGTH: Final = ROADMAP_TITLE_MAX_LENGTH
ROADMAP_ITEM_DETAILS_MAX_LENGTH: Final = 8000
ROADMAP_ITEM_OPTIONAL_BILINGUAL_MAX_LENGTHS: Final = {
    "phase": ROADMAP_STATUS_LABEL_MAX_LENGTH,
    "expected_outcome": ROADMAP_VISION_MAX_LENGTH,
    "description": ROADMAP_SERVICE_DESCRIPTION_MAX_LENGTH,
    "details": ROADMAP_ITEM_DETAILS_MAX_LENGTH,
}
# One line of an item's details: no ASCII control character, no space at either end and none,
# nor a hyphen, at its start (ADR-015 _STY-135 to STY-138 amendments_, STY-135 D3).
_DETAIL_TEXT: Final = (
    r"[^\u0000-\u0020\u007f-]"  # its first character
    r"(?:[^\u0000-\u001f\u007f]*[^\u0000-\u0020\u007f])?"  # and any after it, to its last
)
# Canonical hyphen-per-level details: lines parted by `\n`, the first at level 0, `- ` at
# level 1, and `-- ` at level 2 only after a level 1 or 2 line. A regular pattern with no
# back-reference or lookaround, so PostgreSQL matches it in time linear in the value.
ROADMAP_ITEM_DETAILS_PATTERN: Final = (
    rf"^{_DETAIL_TEXT}(?:\n(?:{_DETAIL_TEXT}|- {_DETAIL_TEXT}(?:\n-- {_DETAIL_TEXT})*))*$"
)


class RoadmapItem(Base):
    """An item on a roadmap, at a position within its placement (ADR-015, STY-135 S1).

    Its id is one across every tenant, with no other public id. No two items of a roadmap
    share a placement's position; the check waits for the end of the statement, so one
    statement may reorder a placement. Its details are canonical hyphen-per-level text.
    """

    __tablename__ = "roadmap_items"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_roadmap_items_tenant_id_id"),
        UniqueConstraint(
            "tenant_id", "roadmap_id", "id", name="uq_roadmap_items_tenant_id_roadmap_id_id"
        ),
        UniqueConstraint(
            "tenant_id",
            "roadmap_id",
            "placement",
            "position",
            name="uq_roadmap_items_tenant_id_roadmap_id_placement_position",
            deferrable=True,
            initially="IMMEDIATE",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "roadmap_id"],
            ["roadmaps.tenant_id", "roadmaps.id"],
            ondelete="RESTRICT",
            name="fk_roadmap_items_tenant_id_roadmap_id_roadmaps",
        ),
        CheckConstraint(f"placement IN ({_ROADMAP_ITEM_PLACEMENT_VALUES})", name="placement"),
        CheckConstraint("position >= 1", name="position_positive"),
        CheckConstraint("btrim(title_en) <> ''", name="title_en_non_blank"),
        CheckConstraint("title_cy IS NULL OR btrim(title_cy) <> ''", name="title_cy_non_blank"),
        _max_length("title_en", ROADMAP_ITEM_TITLE_MAX_LENGTH),
        _max_length("title_cy", ROADMAP_ITEM_TITLE_MAX_LENGTH, nullable=True),
        *_optional_bilingual_checks(ROADMAP_ITEM_OPTIONAL_BILINGUAL_MAX_LENGTHS),
        CheckConstraint(
            f"details_en IS NULL OR details_en ~ '{ROADMAP_ITEM_DETAILS_PATTERN}'",
            name="details_en_format",
        ),
        CheckConstraint(
            f"details_cy IS NULL OR details_cy ~ '{ROADMAP_ITEM_DETAILS_PATTERN}'",
            name="details_cy_format",
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    tenant_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("tenants.id", ondelete="RESTRICT", name="fk_roadmap_items_tenant_id_tenants"),
        nullable=False,
    )
    roadmap_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    placement: Mapped[str] = mapped_column(Text, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    title_en: Mapped[str] = mapped_column(Text, nullable=False)
    title_cy: Mapped[str | None] = mapped_column(Text, nullable=True)
    description_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    description_cy: Mapped[str | None] = mapped_column(Text, nullable=True)
    expected_outcome_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    expected_outcome_cy: Mapped[str | None] = mapped_column(Text, nullable=True)
    phase_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    phase_cy: Mapped[str | None] = mapped_column(Text, nullable=True)
    details_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    details_cy: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


def _item_link_table_args(
    table: str, column: str, referred: str
) -> tuple[UniqueConstraint | ForeignKeyConstraint, ...]:
    """An item's link to a list entry: one per entry, gone with its item (STY-135 S1, D5)."""
    return (
        UniqueConstraint("tenant_id", "id", name=f"uq_{table}_tenant_id_id"),
        UniqueConstraint(
            "tenant_id", "item_id", column, name=f"uq_{table}_tenant_id_item_id_{column}"
        ),
        ForeignKeyConstraint(
            ["tenant_id", "roadmap_id", "item_id"],
            ["roadmap_items.tenant_id", "roadmap_items.roadmap_id", "roadmap_items.id"],
            ondelete="CASCADE",
            name=f"fk_{table}_tenant_id_item_id_roadmap_items",
        ),
        ForeignKeyConstraint(
            ["tenant_id", column],
            [f"{referred}.tenant_id", f"{referred}.id"],
            ondelete="RESTRICT",
            name=f"fk_{table}_tenant_id_{column}_{referred}",
        ),
    )


class _ItemLink:
    """The columns an item's link to a list entry shares: an unordered set (STY-135 D2)."""

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    # Named by `NAMING_CONVENTION` per table: `fk_<table>_tenant_id_tenants`.
    tenant_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("tenants.id", ondelete="RESTRICT"), nullable=False
    )
    roadmap_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    item_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class ItemTag(_ItemLink, Base):
    """A tag marking an item; added or removed, never changed (STY-135 S1)."""

    __tablename__ = "item_tags"
    __table_args__ = _item_link_table_args("item_tags", "tag_id", "tags")

    tag_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)


class ItemOrganisation(_ItemLink, Base):
    """An organisation an item is for; added or removed, never changed (STY-135 S1)."""

    __tablename__ = "item_organisations"
    __table_args__ = _item_link_table_args("item_organisations", "organisation_id", "organisations")

    organisation_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)


# A scratch's payload as `jsonb::text` spells it, in bytes: twice the API's 1 MiB body
# limit, a margin for the spacing `jsonb::text` adds (STY-143 D4). Growth of any other kind
# (a defaulted key, a number written out in full) is the wire model's to bound (STY-153).
ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES: Final = 2 * 1024 * 1024


class RoadmapScratch(Base):
    """A person's unsaved edits to a roadmap, private to them (ADR-015 _Editing_, STY-143).

    One per person per roadmap, never history: no change set guards or summarises it.
    Owner-only forced row-level security hides it from every other person, a Tenant Admin
    included. Each write takes a fresh `uuidv7()` `version`, so a scratch deleted and
    written again never repeats one (D4).
    """

    __tablename__ = "roadmap_scratches"
    __table_args__ = (
        ForeignKeyConstraint(
            ["tenant_id", "roadmap_id"],
            ["roadmaps.tenant_id", "roadmaps.id"],
            ondelete="RESTRICT",
            name="fk_roadmap_scratches_tenant_id_roadmap_id_roadmaps",
        ),
        CheckConstraint("schema_version >= 1", name="schema_version_positive"),
        CheckConstraint("base_revision >= 1", name="base_revision_positive"),
        CheckConstraint("jsonb_typeof(payload) = 'object'", name="payload_object"),
        CheckConstraint(
            f"octet_length(payload::text) <= {ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES}",
            name="payload_max_bytes",
        ),
    )

    tenant_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey(
            "tenants.id", ondelete="RESTRICT", name="fk_roadmap_scratches_tenant_id_tenants"
        ),
        primary_key=True,
    )
    roadmap_id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    person_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("people.id", ondelete="RESTRICT", name="fk_roadmap_scratches_person_id_people"),
        primary_key=True,
    )
    schema_version: Mapped[int] = mapped_column(Integer, nullable=False)
    # The draft revision the scratch started from; its bases are in the payload (D2).
    base_revision: Mapped[int] = mapped_column(BigInteger, nullable=False)
    version: Mapped[UUID] = mapped_column(Uuid, nullable=False, server_default=UUIDV7_DEFAULT)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    warned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class AuthSession(Base):
    """Opaque server-side session storing only the SHA-256 hash of its token (ADR-018)."""

    __tablename__ = "sessions"
    __table_args__ = (
        UniqueConstraint("token_hash", name="uq_sessions_token_hash"),
        CheckConstraint("octet_length(token_hash) = 32", name="token_hash_sha256"),
        CheckConstraint("provider IN ('google', 'entra', 'local_mock')", name="provider"),
        CheckConstraint("idle_expires_at > signed_in_at", name="idle_after_signed_in"),
        CheckConstraint("idle_expires_at <= absolute_expires_at", name="idle_within_absolute"),
        CheckConstraint(
            "absolute_expires_at <= signed_in_at + interval '10 hours 5 minutes'",
            name="absolute_max_lifetime",
        ),
        CheckConstraint("last_activity_at >= signed_in_at", name="last_activity_after_signed_in"),
        CheckConstraint(
            "revoked_at IS NULL OR revoked_at >= signed_in_at",
            name="revoked_after_signed_in",
        ),
        CheckConstraint(
            "revoked_at IS NOT NULL OR identity_id IS NOT NULL", name="identity_unless_revoked"
        ),
        Index(
            "ix_sessions_person_id_active",
            "person_id",
            postgresql_where=text("revoked_at IS NULL"),
        ),
        Index("ix_sessions_absolute_expires_at", "absolute_expires_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    token_hash: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    person_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("people.id", ondelete="RESTRICT", name="fk_sessions_person_id_people"),
        nullable=False,
    )
    # `None` once the identity is removed, which revokes its sessions first (STY-259 D3).
    identity_id: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey("identities.id", ondelete="SET NULL", name="fk_sessions_identity_id_identities"),
        nullable=True,
    )
    provider: Mapped[str] = mapped_column(Text, nullable=False)
    signed_in_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    last_activity_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    idle_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    absolute_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class SignInTransaction(Base):
    """Single-use OIDC sign-in/redeem/link transaction (ADR-018, STY-106 D14)."""

    __tablename__ = "sign_in_transactions"
    __table_args__ = (
        UniqueConstraint("state_hash", name="uq_sign_in_transactions_state_hash"),
        UniqueConstraint("cookie_token_hash", name="uq_sign_in_transactions_cookie_token_hash"),
        CheckConstraint("octet_length(state_hash) = 32", name="state_hash_sha256"),
        CheckConstraint("octet_length(cookie_token_hash) = 32", name="cookie_token_hash_sha256"),
        CheckConstraint("btrim(nonce) <> ''", name="nonce_non_blank"),
        CheckConstraint("btrim(code_verifier) <> ''", name="code_verifier_non_blank"),
        _max_length("nonce", SIGN_IN_SECRET_MAX_LENGTH),
        _max_length("code_verifier", SIGN_IN_SECRET_MAX_LENGTH),
        CheckConstraint("provider IN ('google', 'entra', 'local_mock')", name="provider"),
        CheckConstraint(
            "btrim(issuer) <> '' AND issuer ~ '^https?://[^[:space:]]+$'",
            name="issuer_canonical_url",
        ),
        _max_length("issuer", ISSUER_MAX_LENGTH),
        CheckConstraint("purpose IN ('sign-in', 'redeem', 'link')", name="purpose"),
        CheckConstraint(
            "return_path ~ '^/' AND length(return_path) <= 512",
            name="return_path_relative",
        ),
        CheckConstraint(
            "((purpose = 'sign-in' AND invitation_id IS NULL"
            " AND initiating_session_id IS NULL AND initiating_person_id IS NULL)"
            " OR (purpose = 'redeem' AND invitation_id IS NOT NULL"
            " AND initiating_session_id IS NULL AND initiating_person_id IS NULL)"
            " OR (purpose = 'link' AND invitation_id IS NULL"
            " AND initiating_session_id IS NOT NULL AND initiating_person_id IS NOT NULL))"
            " IS TRUE",
            name="purpose_fields",
        ),
        CheckConstraint("expires_at > created_at", name="expires_after_created"),
        CheckConstraint(
            "expires_at <= created_at + interval '15 minutes'",
            name="max_lifetime",
        ),
        CheckConstraint(
            "consumed_at IS NULL OR consumed_at >= created_at",
            name="consumed_after_created",
        ),
        Index("ix_sign_in_transactions_expires_at", "expires_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=UUIDV7_DEFAULT)
    state_hash: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    cookie_token_hash: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    nonce: Mapped[str] = mapped_column(Text, nullable=False)
    code_verifier: Mapped[str] = mapped_column(Text, nullable=False)
    provider: Mapped[str] = mapped_column(Text, nullable=False)
    issuer: Mapped[str] = mapped_column(Text, nullable=False)
    purpose: Mapped[str] = mapped_column(Text, nullable=False)
    return_path: Mapped[str] = mapped_column(Text, nullable=False)
    invitation_id: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey(
            "invitations.id",
            ondelete="RESTRICT",
            name="fk_sign_in_transactions_invitation_id_invitations",
        ),
        nullable=True,
    )
    initiating_session_id: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey(
            "sessions.id",
            ondelete="RESTRICT",
            name="fk_sign_in_transactions_initiating_session_id_sessions",
        ),
        nullable=True,
    )
    initiating_person_id: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey(
            "people.id",
            ondelete="RESTRICT",
            name="fk_sign_in_transactions_initiating_person_id_people",
        ),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
