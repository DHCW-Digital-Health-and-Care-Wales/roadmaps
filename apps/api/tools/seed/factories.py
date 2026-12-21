"""Reusable ORM seed factories and change-set helpers (`STY-093`, `STY-115` to `STY-140`).

Every factory flushes before returning so generated primary keys and dependent rows
(such as `TenantScope`) are immediately visible even when `autoflush=False`. Every
tenant-owned write (`roles`, `role_permissions`, `memberships`, `invitations`,
`roadmap_assignments` in an access change set; `families`, `categories`, `organisations`,
`tags` in a lists change set; a `roadmaps` row in its own roadmap change set, and its
`roadmap_items`, `item_tags` and `item_organisations` in that or a later one, and its
`publications` in a `'publish'`, `'unpublish'` or `'retire'` one) runs with
`session_replication_role = 'origin'` and all triggers active through the real
open/sign-off routines, whose lists and roadmap sign-offs store their snapshots.
"""

import contextlib
from collections.abc import Callable, Generator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from functools import partial
from typing import Any, Literal
from uuid import UUID

from sqlalchemy import TextClause, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from roadmaps_api.authz import (
    SHIPPED_ROLE_NAMES,
    SHIPPED_ROLES,
    Permission,
    ShippedRoleKey,
)
from roadmaps_api.database import PERSON_SETTING, TENANT_SETTING
from roadmaps_api.models import (
    AuthSession,
    Category,
    ChangeSet,
    Family,
    Identity,
    Invitation,
    ItemOrganisation,
    ItemTag,
    Membership,
    Organisation,
    Person,
    Publication,
    Roadmap,
    RoadmapAssignment,
    RoadmapItem,
    RoadmapScratch,
    Role,
    RolePermission,
    SignInTransaction,
    Snapshot,
    Tag,
    Tenant,
    TenantScope,
)
from roadmaps_api.repositories.change_set import (
    AccessChangeSetRepository,
    ChangeSetRepository,
    ListsChangeSetRepository,
    PersonRoadmapChangeKind,
    RoadmapChangeSetRepository,
)
from roadmaps_api.repositories.roadmap_snapshots import SnapshotAuthorKind
from roadmaps_api.scratch_payload import SCRATCH_SCHEMA_VERSION
from roadmaps_api.services.invitations import hash_invitation_token
from roadmaps_api.services.sessions import hash_token
from tools.seed.deterministic import request_hash_for
from tools.seed.personas import LOCAL_MOCK_ISSUER, TenantSpec

# The kinds an internal roadmap change set takes (STY-116 D8, STY-140); a person creates
# (STY-127).
type SystemRoadmapChangeKind = Literal["import", "save", "retire", "publish", "unpublish"]


@dataclass(frozen=True)
class _InternalRoutines:
    """A scope's internal open and sign-off routines, which take a tenant and no person."""

    open: TextClause
    sign_off: TextClause


_ACCESS_INTERNAL = _InternalRoutines(
    open=text(
        "SELECT change_set_id FROM public.open_access_change_set_internal("
        " :tenant_id, 'access_change', 'system', NULL, 'seed',"
        " :idempotency_key, :request_hash, :note, NULL)"
    ),
    sign_off=text("SELECT public.sign_off_access_change_set_internal(:tenant_id, :change_set_id)"),
)
_LISTS_INTERNAL = _InternalRoutines(
    open=text(
        "SELECT change_set_id FROM public.open_lists_change_set_internal("
        " :tenant_id, 'list_change', 'system', NULL, 'seed',"
        " :idempotency_key, :request_hash, :note, NULL)"
    ),
    sign_off=text("SELECT public.sign_off_lists_change_set_internal(:tenant_id, :change_set_id)"),
)
_ROADMAP_INTERNAL = _InternalRoutines(
    open=text(
        "SELECT change_set_id FROM public.open_roadmap_change_set_internal("
        " :tenant_id, :roadmap_id, :kind, :actor_kind, :actor_person_id, :actor_ref,"
        " :idempotency_key, :request_hash, :note, NULL)"
    ),
    sign_off=text("SELECT public.sign_off_roadmap_change_set_internal(:tenant_id, :change_set_id)"),
)
_GET_LOCAL_CONFIG = text("SELECT current_setting(:setting, true)")
_SET_LOCAL_CONFIG = text("SELECT set_config(:setting, :value, true)")


@dataclass(frozen=True)
class ChangeSetRequest:
    idempotency_key: str
    request_hash: bytes
    note: str | None = None

    @classmethod
    def seeded(cls, seed: int, key: str, *, note: str | None = None) -> ChangeSetRequest:
        """Builds a `ChangeSetRequest` whose `request_hash` is deterministically derived."""
        return cls(
            idempotency_key=key,
            request_hash=request_hash_for(seed, key),
            note=note,
        )


@dataclass(frozen=True)
class PersonInput:
    display_name: str
    email: str
    subject: str
    created_at: datetime
    issuer: str = LOCAL_MOCK_ISSUER
    disabled_at: datetime | None = None
    last_sign_in_at: datetime | None = None
    person_id: UUID | None = None
    identity_id: UUID | None = None


@dataclass(frozen=True)
class IdentityInput:
    person_id: UUID
    email: str
    subject: str
    created_at: datetime
    issuer: str = LOCAL_MOCK_ISSUER
    last_sign_in_at: datetime | None = None
    identity_id: UUID | None = None


@dataclass(frozen=True)
class RoleInput:
    tenant_id: UUID
    name: str
    created_at: datetime
    system_key: ShippedRoleKey | None = None
    permissions: frozenset[Permission] = frozenset()
    role_id: UUID | None = None


@dataclass(frozen=True)
class MembershipInput:
    tenant_id: UUID
    person_id: UUID
    role_id: UUID
    created_at: datetime
    ended_at: datetime | None = None
    membership_id: UUID | None = None


@dataclass(frozen=True, kw_only=True)
class InvitationInput:
    """An invitation issued by a person, or by a platform job when its execution id is set.

    A revoked or redeemed invitation names the person who revoked or redeemed it.
    """

    tenant_id: UUID
    email: str
    role_id: UUID
    raw_token: str
    created_at: datetime
    expires_at: datetime
    invited_by_person_id: UUID | None = None
    issued_by_platform_execution_id: str | None = None
    provider: str = "local_mock"
    revoked_at: datetime | None = None
    revoked_by_person_id: UUID | None = None
    redeemed_at: datetime | None = None
    redeemed_by_person_id: UUID | None = None
    invitation_id: UUID | None = None


@dataclass(frozen=True, kw_only=True)
class FamilyInput:
    tenant_id: UUID
    name_en: str
    colour: str
    created_at: datetime
    name_cy: str | None = None
    retired_at: datetime | None = None
    family_id: UUID | None = None


@dataclass(frozen=True, kw_only=True)
class CategoryInput:
    tenant_id: UUID
    key: str
    position: int
    name_en: str
    created_at: datetime
    name_cy: str | None = None
    retired_at: datetime | None = None
    category_id: UUID | None = None


@dataclass(frozen=True, kw_only=True)
class OrganisationInput:
    tenant_id: UUID
    code: str
    short_name: str
    name_en: str
    created_at: datetime
    name_cy: str | None = None
    national: bool = False
    retired_at: datetime | None = None
    organisation_id: UUID | None = None


@dataclass(frozen=True, kw_only=True)
class TagInput:
    tenant_id: UUID
    name_en: str
    created_at: datetime
    name_cy: str | None = None
    retired_at: datetime | None = None
    tag_id: UUID | None = None


@dataclass(frozen=True, kw_only=True)
class RoadmapInput:
    """A new roadmap; its id is known before its change set opens on it (STY-116 S2)."""

    tenant_id: UUID
    roadmap_id: UUID
    short_name: str
    slug: str
    title_en: str
    created_at: datetime
    title_cy: str | None = None
    family_id: UUID | None = None
    category_id: UUID | None = None
    status_label_en: str | None = None
    status_label_cy: str | None = None
    product_lead: str | None = None
    last_updated: date | None = None
    vision_en: str | None = None
    vision_cy: str | None = None
    service_description_en: str | None = None
    service_description_cy: str | None = None


@dataclass(frozen=True, kw_only=True)
class PublicationInput:
    """An active publication of a roadmap's snapshot by the `'publish'` change set open on it."""

    tenant_id: UUID
    roadmap_id: UUID
    snapshot_id: UUID
    published_by_change_set_id: UUID
    published_at: datetime
    publication_id: UUID | None = None


@dataclass(frozen=True, kw_only=True)
class RoadmapAssignmentInput:
    assignment_id: UUID
    tenant_id: UUID
    roadmap_id: UUID
    person_id: UUID
    created_at: datetime


@dataclass(frozen=True, kw_only=True)
class RoadmapItemInput:
    """An item at a placement's position; its links are `ItemTagInput`/`ItemOrganisationInput`."""

    tenant_id: UUID
    roadmap_id: UUID
    placement: str
    position: int
    title_en: str
    created_at: datetime
    title_cy: str | None = None
    description_en: str | None = None
    description_cy: str | None = None
    expected_outcome_en: str | None = None
    expected_outcome_cy: str | None = None
    phase_en: str | None = None
    phase_cy: str | None = None
    details_en: str | None = None
    details_cy: str | None = None
    item_id: UUID | None = None


@dataclass(frozen=True, kw_only=True)
class ItemTagInput:
    tenant_id: UUID
    roadmap_id: UUID
    item_id: UUID
    tag_id: UUID
    created_at: datetime
    item_tag_id: UUID | None = None


@dataclass(frozen=True, kw_only=True)
class ItemOrganisationInput:
    tenant_id: UUID
    roadmap_id: UUID
    item_id: UUID
    organisation_id: UUID
    created_at: datetime
    item_organisation_id: UUID | None = None


@dataclass(frozen=True, kw_only=True)
class RoadmapScratchInput:
    """A person's private scratch of a roadmap (never history, opens no change set)."""

    tenant_id: UUID
    roadmap_id: UUID
    person_id: UUID
    base_revision: int
    version: UUID
    payload: dict[str, Any]
    created_at: datetime
    schema_version: int = SCRATCH_SCHEMA_VERSION
    warned_at: datetime | None = None


@dataclass(frozen=True)
class SessionInput:
    person_id: UUID
    identity_id: UUID
    raw_token: str
    signed_in_at: datetime
    provider: str = "local_mock"
    last_activity_at: datetime | None = None
    idle_expires_at: datetime | None = None
    absolute_expires_at: datetime | None = None
    revoked_at: datetime | None = None
    session_id: UUID | None = None


@dataclass(frozen=True)
class SignInTransactionInput:
    raw_state: str
    raw_cookie_token: str
    nonce: str
    code_verifier: str
    created_at: datetime
    expires_at: datetime
    provider: str = "local_mock"
    issuer: str = LOCAL_MOCK_ISSUER
    purpose: str = "sign-in"
    return_path: str = "/"
    invitation_id: UUID | None = None
    initiating_session_id: UUID | None = None
    initiating_person_id: UUID | None = None
    consumed_at: datetime | None = None
    transaction_id: UUID | None = None


def _set_local_settings(session: Session, tenant_value: str, person_value: str) -> None:
    session.execute(_SET_LOCAL_CONFIG, {"setting": TENANT_SETTING, "value": tenant_value})
    session.execute(_SET_LOCAL_CONFIG, {"setting": PERSON_SETTING, "value": person_value})


@contextmanager
def _system_change_set(
    session: Session,
    tenant_id: UUID,
    request: ChangeSetRequest,
    routines: _InternalRoutines,
    scope_params: Mapping[str, object] | None = None,
) -> Generator[UUID]:
    change_set_id: UUID = session.execute(
        routines.open,
        {
            **(scope_params or {}),
            "tenant_id": tenant_id,
            "idempotency_key": request.idempotency_key,
            "request_hash": request.request_hash,
            "note": request.note,
        },
    ).scalar_one()
    yield change_set_id
    session.flush()
    session.execute(routines.sign_off, {"tenant_id": tenant_id, "change_set_id": change_set_id})


@contextmanager
def system_access_change_set(
    session: Session,
    tenant_id: UUID,
    request: ChangeSetRequest,
) -> Generator[UUID]:
    """Opens and signs off an internal `'system'` (`'seed'`) access change set around writes."""
    with _system_change_set(
        session,
        tenant_id,
        request,
        _ACCESS_INTERNAL,
    ) as change_set_id:
        yield change_set_id


@contextmanager
def system_lists_change_set(
    session: Session,
    tenant_id: UUID,
    request: ChangeSetRequest,
) -> Generator[UUID]:
    """Opens and signs off an internal `'system'` (`'seed'`) lists change set around writes."""
    with _system_change_set(
        session,
        tenant_id,
        request,
        _LISTS_INTERNAL,
    ) as change_set_id:
        yield change_set_id


@contextmanager
def internal_roadmap_change_set(  # noqa: PLR0913 - one keyword per internal actor field
    session: Session,
    tenant_id: UUID,
    roadmap_id: UUID,
    request: ChangeSetRequest,
    *,
    kind: SystemRoadmapChangeKind = "save",
    actor_kind: SnapshotAuthorKind,
    actor_person_id: UUID | None = None,
    actor_ref: str | None = None,
) -> Generator[UUID]:
    """Opens and signs off an internal roadmap change set with explicit actor attributes."""
    with _system_change_set(
        session,
        tenant_id,
        request,
        _ROADMAP_INTERNAL,
        {
            "roadmap_id": roadmap_id,
            "kind": kind,
            "actor_kind": actor_kind,
            "actor_person_id": actor_person_id,
            "actor_ref": actor_ref,
        },
    ) as change_set_id:
        yield change_set_id


@contextmanager
def system_roadmap_change_set(
    session: Session,
    tenant_id: UUID,
    roadmap_id: UUID,
    request: ChangeSetRequest,
    *,
    kind: SystemRoadmapChangeKind = "import",
) -> Generator[UUID]:
    """Opens and signs off an internal `'system'` (`'seed'`) change set on one roadmap."""
    with internal_roadmap_change_set(
        session,
        tenant_id,
        roadmap_id,
        request,
        kind=kind,
        actor_kind="system",
        actor_ref="seed",
    ) as change_set_id:
        yield change_set_id


@contextmanager
def _person_change_set(
    session: Session,
    tenant_id: UUID,
    person_id: UUID,
    request: ChangeSetRequest,
    repo: ChangeSetRepository,
) -> Generator[UUID]:
    prior_tenant = str(
        session.execute(_GET_LOCAL_CONFIG, {"setting": TENANT_SETTING}).scalar() or ""
    )
    prior_person = str(
        session.execute(_GET_LOCAL_CONFIG, {"setting": PERSON_SETTING}).scalar() or ""
    )
    _set_local_settings(session, str(tenant_id), str(person_id))
    try:
        opened = repo.open(
            idempotency_key=request.idempotency_key,
            request_hash=request.request_hash,
            note=request.note,
        )
        yield opened.change_set_id
        session.flush()
        repo.sign_off(opened.change_set_id)
    except BaseException:
        # On a database error the transaction is already aborted or pending rollback;
        # suppressing SQLAlchemyError preserves the original error (and its sqlstate).
        with contextlib.suppress(SQLAlchemyError):
            _set_local_settings(session, prior_tenant, prior_person)
        raise
    _set_local_settings(session, prior_tenant, prior_person)


@contextmanager
def person_access_change_set(
    session: Session,
    tenant_id: UUID,
    person_id: UUID,
    request: ChangeSetRequest,
) -> Generator[UUID]:
    """Opens and signs off a `'person'` access change set via `AccessChangeSetRepository`."""
    with _person_change_set(
        session,
        tenant_id,
        person_id,
        request,
        AccessChangeSetRepository(session, tenant_id),
    ) as change_set_id:
        yield change_set_id


@contextmanager
def person_lists_change_set(
    session: Session,
    tenant_id: UUID,
    person_id: UUID,
    request: ChangeSetRequest,
) -> Generator[UUID]:
    """Opens and signs off a `'person'` lists change set via `ListsChangeSetRepository`."""
    with _person_change_set(
        session,
        tenant_id,
        person_id,
        request,
        ListsChangeSetRepository(session, tenant_id),
    ) as change_set_id:
        yield change_set_id


@contextmanager
def person_roadmap_change_set(  # noqa: PLR0913 - the roadmap and its kind beside the four
    session: Session,
    tenant_id: UUID,
    person_id: UUID,
    roadmap_id: UUID,
    request: ChangeSetRequest,
    *,
    kind: PersonRoadmapChangeKind,
) -> Generator[UUID]:
    """Opens and signs off a `'person'` change set on one roadmap via its repository.

    Opening moves the roadmap's revision on in the database only, so a `Roadmap` loaded
    before it holds the old revision; the ORM's update leaves the column alone.
    """
    with _person_change_set(
        session,
        tenant_id,
        person_id,
        request,
        RoadmapChangeSetRepository(session, tenant_id, roadmap_id=roadmap_id, kind=kind),
    ) as change_set_id:
        yield change_set_id


def create_tenant(
    session: Session,
    spec: TenantSpec,
    *,
    created_at: datetime,
    tenant_id: UUID | None = None,
) -> Tenant:
    """Creates and flushes a `Tenant` with its `'access'` and `'lists'` `TenantScope` rows."""
    tenant = Tenant(
        slug=spec.slug,
        name_en=spec.name_en,
        name_cy=spec.name_cy,
        created_at=created_at,
        updated_at=created_at,
    )
    if tenant_id is not None:
        tenant.id = tenant_id
    session.add(tenant)
    session.flush()
    for scope in ("access", "lists"):
        session.add(
            TenantScope(
                tenant_id=tenant.id,
                scope=scope,
                revision=0,
                updated_at=created_at,
            )
        )
    session.flush()
    return tenant


def create_role(
    session: Session,
    data: RoleInput,
    *,
    permission_id_for: Callable[[Permission], UUID] | None = None,
) -> Role:
    """Creates and flushes a `Role` and its `RolePermission` rows inside an open change set."""
    role = Role(
        tenant_id=data.tenant_id,
        name=data.name,
        system_key=None if data.system_key is None else data.system_key.value,
        created_at=data.created_at,
        updated_at=data.created_at,
    )
    if data.role_id is not None:
        role.id = data.role_id
    session.add(role)
    session.flush()
    for permission in sorted(data.permissions):
        role_permission = RolePermission(
            tenant_id=data.tenant_id,
            role_id=role.id,
            permission=permission.value,
            created_at=data.created_at,
        )
        if permission_id_for is not None:
            role_permission.id = permission_id_for(permission)
        session.add(role_permission)
    session.flush()
    return role


def create_shipped_roles(
    session: Session,
    *,
    tenant_id: UUID,
    created_at: datetime,
    role_id_for: Callable[[ShippedRoleKey], UUID] | None = None,
    permission_id_for: Callable[[ShippedRoleKey, Permission], UUID] | None = None,
) -> dict[ShippedRoleKey, Role]:
    """Creates and flushes the ADR-019 shipped roles and permissions inside an open change set."""
    return {
        role_key: create_role(
            session,
            RoleInput(
                tenant_id=tenant_id,
                name=SHIPPED_ROLE_NAMES[role_key],
                created_at=created_at,
                system_key=role_key,
                permissions=permissions,
                role_id=None if role_id_for is None else role_id_for(role_key),
            ),
            permission_id_for=None
            if permission_id_for is None
            else partial(permission_id_for, role_key),
        )
        for role_key, permissions in SHIPPED_ROLES.items()
    }


def create_person_with_identity(session: Session, data: PersonInput) -> tuple[Person, Identity]:
    """Creates and flushes a `Person` and their initial `Identity`."""
    person = Person(
        display_name=data.display_name,
        disabled_at=data.disabled_at,
        created_at=data.created_at,
        updated_at=data.disabled_at or data.created_at,
    )
    if data.person_id is not None:
        person.id = data.person_id
    session.add(person)
    session.flush()

    identity = create_identity(
        session,
        IdentityInput(
            person_id=person.id,
            email=data.email,
            subject=data.subject,
            created_at=data.created_at,
            issuer=data.issuer,
            last_sign_in_at=data.last_sign_in_at,
            identity_id=data.identity_id,
        ),
    )
    return person, identity


def create_identity(session: Session, data: IdentityInput) -> Identity:
    """Creates and flushes an `Identity` for an existing `Person`."""
    identity = Identity(
        person_id=data.person_id,
        issuer=data.issuer,
        subject=data.subject,
        email=data.email,
        last_sign_in_at=data.last_sign_in_at,
        linked_at=data.created_at,
        created_at=data.created_at,
        updated_at=data.created_at,
    )
    if data.identity_id is not None:
        identity.id = data.identity_id
    session.add(identity)
    session.flush()
    return identity


def create_membership(session: Session, data: MembershipInput) -> Membership:
    """Creates and flushes a `Membership`, ended when `ended_at` is set, inside a change set."""
    membership = Membership(
        tenant_id=data.tenant_id,
        person_id=data.person_id,
        role_id=data.role_id,
        ended_at=data.ended_at,
        created_at=data.created_at,
        updated_at=data.ended_at or data.created_at,
    )
    if data.membership_id is not None:
        membership.id = data.membership_id
    session.add(membership)
    session.flush()
    return membership


def create_invitation(session: Session, data: InvitationInput) -> Invitation:
    """Creates and flushes an `Invitation` storing only the SHA-256 token hash."""
    invitation = Invitation(
        tenant_id=data.tenant_id,
        email=data.email,
        provider=data.provider,
        role_id=data.role_id,
        token_hash=hash_invitation_token(data.raw_token),
        invited_by_kind="person"
        if data.issued_by_platform_execution_id is None
        else "platform_job",
        invited_by_person_id=data.invited_by_person_id,
        issued_by_platform_execution_id=data.issued_by_platform_execution_id,
        revoked_at=data.revoked_at,
        revoked_by_kind=None if data.revoked_at is None else "person",
        revoked_by_person_id=data.revoked_by_person_id,
        redeemed_at=data.redeemed_at,
        redeemed_by_person_id=data.redeemed_by_person_id,
        created_at=data.created_at,
        updated_at=data.revoked_at or data.redeemed_at or data.created_at,
        expires_at=data.expires_at,
    )
    if data.invitation_id is not None:
        invitation.id = data.invitation_id
    session.add(invitation)
    session.flush()
    return invitation


def create_family(session: Session, data: FamilyInput) -> Family:
    """Creates and flushes a `Family`, retired when `retired_at` is set, in a lists change set."""
    family = Family(
        tenant_id=data.tenant_id,
        name_en=data.name_en,
        name_cy=data.name_cy,
        colour=data.colour,
        retired_at=data.retired_at,
        created_at=data.created_at,
        updated_at=data.retired_at or data.created_at,
    )
    if data.family_id is not None:
        family.id = data.family_id
    session.add(family)
    session.flush()
    return family


def create_category(session: Session, data: CategoryInput) -> Category:
    """Creates and flushes a `Category`, retired when `retired_at` is set, in a lists change set."""
    category = Category(
        tenant_id=data.tenant_id,
        key=data.key,
        position=data.position,
        name_en=data.name_en,
        name_cy=data.name_cy,
        retired_at=data.retired_at,
        created_at=data.created_at,
        updated_at=data.retired_at or data.created_at,
    )
    if data.category_id is not None:
        category.id = data.category_id
    session.add(category)
    session.flush()
    return category


def create_organisation(session: Session, data: OrganisationInput) -> Organisation:
    """Creates and flushes an `Organisation`, retired by `retired_at`, in a lists change set."""
    organisation = Organisation(
        tenant_id=data.tenant_id,
        code=data.code,
        short_name=data.short_name,
        name_en=data.name_en,
        name_cy=data.name_cy,
        national=data.national,
        retired_at=data.retired_at,
        created_at=data.created_at,
        updated_at=data.retired_at or data.created_at,
    )
    if data.organisation_id is not None:
        organisation.id = data.organisation_id
    session.add(organisation)
    session.flush()
    return organisation


def create_tag(session: Session, data: TagInput) -> Tag:
    """Creates and flushes a `Tag`, retired when `retired_at` is set, in a lists change set."""
    tag = Tag(
        tenant_id=data.tenant_id,
        name_en=data.name_en,
        name_cy=data.name_cy,
        retired_at=data.retired_at,
        created_at=data.created_at,
        updated_at=data.retired_at or data.created_at,
    )
    if data.tag_id is not None:
        tag.id = data.tag_id
    session.add(tag)
    session.flush()
    return tag


def create_roadmap(session: Session, data: RoadmapInput) -> Roadmap:
    """Creates and flushes a `Roadmap` at revision 1, inside a change set opened on its id."""
    roadmap = Roadmap(
        id=data.roadmap_id,
        tenant_id=data.tenant_id,
        short_name=data.short_name,
        slug=data.slug,
        title_en=data.title_en,
        title_cy=data.title_cy,
        family_id=data.family_id,
        category_id=data.category_id,
        status_label_en=data.status_label_en,
        status_label_cy=data.status_label_cy,
        product_lead=data.product_lead,
        last_updated=data.last_updated,
        vision_en=data.vision_en,
        vision_cy=data.vision_cy,
        service_description_en=data.service_description_en,
        service_description_cy=data.service_description_cy,
        revision=1,
        created_at=data.created_at,
        updated_at=data.created_at,
    )
    session.add(roadmap)
    session.flush()
    return roadmap


def latest_roadmap_snapshot_id(session: Session, tenant_id: UUID, roadmap_id: UUID) -> UUID:
    """The id of the snapshot the roadmap's latest snapshot-storing change set stored."""
    return session.scalars(
        select(Snapshot.id)
        .join(
            ChangeSet,
            (ChangeSet.tenant_id == Snapshot.tenant_id) & (ChangeSet.id == Snapshot.change_set_id),
        )
        .where(Snapshot.tenant_id == tenant_id, Snapshot.scope_id == roadmap_id)
        .order_by(ChangeSet.revision.desc())
        .limit(1)
    ).one()


def create_publication(session: Session, data: PublicationInput) -> Publication:
    """Creates and flushes an active `Publication` inside the `'publish'` change set it names."""
    publication = Publication(
        tenant_id=data.tenant_id,
        roadmap_id=data.roadmap_id,
        snapshot_id=data.snapshot_id,
        published_by_change_set_id=data.published_by_change_set_id,
        published_at=data.published_at,
    )
    if data.publication_id is not None:
        publication.id = data.publication_id
    session.add(publication)
    session.flush()
    return publication


def end_publication(
    session: Session, publication: Publication, *, ended_by_change_set_id: UUID, ended_at: datetime
) -> None:
    """Ends an active publication in the `'publish'`, `'unpublish'` or `'retire'` it names."""
    publication.ended_at = ended_at
    publication.ended_by_change_set_id = ended_by_change_set_id
    session.flush()


def create_roadmap_assignment(session: Session, data: RoadmapAssignmentInput) -> RoadmapAssignment:
    """Creates and flushes an active `RoadmapAssignment`; call it inside an access change set."""
    assignment = RoadmapAssignment(
        id=data.assignment_id,
        tenant_id=data.tenant_id,
        roadmap_id=data.roadmap_id,
        person_id=data.person_id,
        created_at=data.created_at,
        updated_at=data.created_at,
    )
    session.add(assignment)
    session.flush()
    return assignment


def create_roadmap_item(session: Session, data: RoadmapItemInput) -> RoadmapItem:
    """Creates and flushes a `RoadmapItem` inside a change set open on its roadmap."""
    item = RoadmapItem(
        tenant_id=data.tenant_id,
        roadmap_id=data.roadmap_id,
        placement=data.placement,
        position=data.position,
        title_en=data.title_en,
        title_cy=data.title_cy,
        description_en=data.description_en,
        description_cy=data.description_cy,
        expected_outcome_en=data.expected_outcome_en,
        expected_outcome_cy=data.expected_outcome_cy,
        phase_en=data.phase_en,
        phase_cy=data.phase_cy,
        details_en=data.details_en,
        details_cy=data.details_cy,
        created_at=data.created_at,
        updated_at=data.created_at,
    )
    if data.item_id is not None:
        item.id = data.item_id
    session.add(item)
    session.flush()
    return item


def create_item_tag(session: Session, data: ItemTagInput) -> ItemTag:
    """Creates and flushes an `ItemTag` inside a change set open on its item's roadmap."""
    link = ItemTag(
        tenant_id=data.tenant_id,
        roadmap_id=data.roadmap_id,
        item_id=data.item_id,
        tag_id=data.tag_id,
        created_at=data.created_at,
    )
    if data.item_tag_id is not None:
        link.id = data.item_tag_id
    session.add(link)
    session.flush()
    return link


def create_item_organisation(session: Session, data: ItemOrganisationInput) -> ItemOrganisation:
    """Creates and flushes an `ItemOrganisation` inside a change set open on its item's roadmap."""
    link = ItemOrganisation(
        tenant_id=data.tenant_id,
        roadmap_id=data.roadmap_id,
        item_id=data.item_id,
        organisation_id=data.organisation_id,
        created_at=data.created_at,
    )
    if data.item_organisation_id is not None:
        link.id = data.item_organisation_id
    session.add(link)
    session.flush()
    return link


def create_roadmap_scratch(session: Session, data: RoadmapScratchInput) -> RoadmapScratch:
    """Creates and flushes a `RoadmapScratch` outside any change set."""
    scratch = RoadmapScratch(
        tenant_id=data.tenant_id,
        roadmap_id=data.roadmap_id,
        person_id=data.person_id,
        schema_version=data.schema_version,
        base_revision=data.base_revision,
        version=data.version,
        payload=data.payload,
        warned_at=data.warned_at,
        created_at=data.created_at,
        updated_at=data.created_at,
    )
    session.add(scratch)
    session.flush()
    return scratch


def create_session(session: Session, data: SessionInput) -> AuthSession:
    """Creates and flushes an `AuthSession` storing only the SHA-256 token hash (D14)."""
    idle_expires_at = data.idle_expires_at or (data.signed_in_at + timedelta(minutes=60))
    absolute_expires_at = data.absolute_expires_at or (data.signed_in_at + timedelta(hours=10))
    auth_session = AuthSession(
        token_hash=hash_token(data.raw_token),
        person_id=data.person_id,
        identity_id=data.identity_id,
        provider=data.provider,
        signed_in_at=data.signed_in_at,
        last_activity_at=data.last_activity_at or data.signed_in_at,
        idle_expires_at=idle_expires_at,
        absolute_expires_at=absolute_expires_at,
        revoked_at=data.revoked_at,
        created_at=data.signed_in_at,
    )
    if data.session_id is not None:
        auth_session.id = data.session_id
    session.add(auth_session)
    session.flush()
    return auth_session


def create_sign_in_transaction(session: Session, data: SignInTransactionInput) -> SignInTransaction:
    """Creates and flushes a `SignInTransaction` storing hashed state and cookie token (D14)."""
    tx = SignInTransaction(
        state_hash=hash_token(data.raw_state),
        cookie_token_hash=hash_token(data.raw_cookie_token),
        nonce=data.nonce,
        code_verifier=data.code_verifier,
        provider=data.provider,
        issuer=data.issuer,
        purpose=data.purpose,
        return_path=data.return_path,
        invitation_id=data.invitation_id,
        initiating_session_id=data.initiating_session_id,
        initiating_person_id=data.initiating_person_id,
        created_at=data.created_at,
        expires_at=data.expires_at,
        consumed_at=data.consumed_at,
    )
    if data.transaction_id is not None:
        tx.id = data.transaction_id
    session.add(tx)
    session.flush()
    return tx
