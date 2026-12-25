"""The seed factories with test defaults, for setting up rows a test does not exercise.

Each helper calls one factory in `tools/seed/factories.py` over a harness admin session
(`tests/integration/AGENTS.md`), filling what a test seldom cares about: a fixed
`SEED_TIME`, an identity's subject and email from the person's name, and an invitation
issued now for seven days, so it is still pending, under a fresh token. A test passes a
value only when its assertions depend on it. Write access rows inside `access_change_set`,
families, categories, organisations and tags inside `lists_change_set`, and make a
roadmap with `roadmap`, which opens its own change set, and publish it with `publish` or
`roadmap(…, published=True)`; write a roadmap's later changes, its items and their links
among them, inside `roadmap_change_set`.
"""

import re
from collections.abc import Generator, Iterable
from contextlib import contextmanager
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any, Final
from uuid import UUID, uuid4, uuid7

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from roadmaps_api.authz import Permission, ShippedRoleKey
from roadmaps_api.models import (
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
    Snapshot,
    Tag,
    Tenant,
)
from roadmaps_api.repositories.roadmap_snapshots import SnapshotAuthorKind
from roadmaps_api.text import slug
from tests import harness
from tools.seed.factories import (
    CategoryInput,
    ChangeSetRequest,
    FamilyInput,
    IdentityInput,
    InvitationInput,
    ItemOrganisationInput,
    ItemTagInput,
    MembershipInput,
    OrganisationInput,
    PersonInput,
    PublicationInput,
    RoadmapAssignmentInput,
    RoadmapInput,
    RoadmapItemInput,
    RoleInput,
    SystemRoadmapChangeKind,
    TagInput,
    create_category,
    create_family,
    create_identity,
    create_invitation,
    create_item_organisation,
    create_item_tag,
    create_membership,
    create_organisation,
    create_person_with_identity,
    create_publication,
    create_roadmap,
    create_roadmap_assignment,
    create_roadmap_item,
    create_role,
    create_shipped_roles,
    create_tag,
    create_tenant,
    end_publication,
    internal_roadmap_change_set,
    latest_roadmap_snapshot_id,
    system_access_change_set,
    system_lists_change_set,
    system_roadmap_change_set,
)
from tools.seed.personas import LOCAL_MOCK_ISSUER, TenantSpec

SEED_TIME: Final = datetime(2026, 11, 27, 12, 0, tzinfo=UTC)
TEST_SEED: Final = 1
INVITATION_LIFETIME: Final = timedelta(days=7)
# No roadmap's id in any tenant.
UNKNOWN_ROADMAP: Final = UUID("01950000-0000-7000-8000-0000000000ee")


def _handle(display_name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", display_name.lower()).strip("-")


@contextmanager
def access_change_set(session: Session, tenant_id: UUID, key: str) -> Generator[UUID]:
    """A signed-off `'system'` access change set around the writes in its block."""
    with system_access_change_set(
        session, tenant_id, ChangeSetRequest.seeded(TEST_SEED, key)
    ) as change_set_id:
        yield change_set_id


@contextmanager
def lists_change_set(session: Session, tenant_id: UUID, key: str) -> Generator[UUID]:
    """A signed-off `'system'` lists change set around the writes in its block."""
    with system_lists_change_set(
        session, tenant_id, ChangeSetRequest.seeded(TEST_SEED, key)
    ) as change_set_id:
        yield change_set_id


def tenant(session: Session, slug: str) -> Tenant:
    """A tenant named after its slug, with its access and lists scopes."""
    return create_tenant(
        session,
        TenantSpec(slug=slug, name_en=slug.title(), name_cy=slug.title()),
        created_at=SEED_TIME,
    )


def person(
    session: Session,
    display_name: str,
    *,
    issuer: str = LOCAL_MOCK_ISSUER,
    disabled_at: datetime | None = None,
    person_id: UUID | None = None,
) -> tuple[Person, Identity]:
    """A person and an identity whose subject and email derive from the name."""
    handle = _handle(display_name)
    return create_person_with_identity(
        session,
        PersonInput(
            display_name=display_name,
            email=f"{handle}@example.org",
            subject=handle,
            created_at=SEED_TIME,
            issuer=issuer,
            disabled_at=disabled_at,
            person_id=person_id,
        ),
    )


def identity(  # noqa: PLR0913 - one keyword per field a test sets
    session: Session,
    person_id: UUID,
    *,
    issuer: str,
    subject: str,
    email: str | None = None,
    last_sign_in_at: datetime | None = None,
    identity_id: UUID | None = None,
) -> Identity:
    """A further identity, from another issuer, for an existing person."""
    return create_identity(
        session,
        IdentityInput(
            person_id=person_id,
            email=email or f"{subject}@example.org",
            subject=subject,
            created_at=SEED_TIME,
            issuer=issuer,
            last_sign_in_at=last_sign_in_at,
            identity_id=identity_id,
        ),
    )


def role(
    session: Session,
    tenant_id: UUID,
    name: str,
    *permissions: Permission,
    system_key: ShippedRoleKey | None = None,
    role_id: UUID | None = None,
) -> Role:
    """A role holding only the permissions given; call inside `access_change_set`."""
    return create_role(
        session,
        RoleInput(
            tenant_id=tenant_id,
            name=name,
            created_at=SEED_TIME,
            system_key=system_key,
            permissions=frozenset(permissions),
            role_id=role_id,
        ),
    )


def shipped_roles(session: Session, tenant_id: UUID) -> dict[ShippedRoleKey, Role]:
    """The shipped roles with their permissions; call inside `access_change_set`."""
    return create_shipped_roles(
        session,
        tenant_id=tenant_id,
        created_at=SEED_TIME,
        # IDs the database made would have SQLAlchemy insert each row in a statement of its
        # own, to read it back.
        permission_id_for=lambda _role, _permission: uuid7(),
    )


def membership(
    session: Session,
    tenant_id: UUID,
    person_id: UUID,
    role_id: UUID,
    *,
    ended_at: datetime | None = None,
) -> Membership:
    """A membership, ended when `ended_at` is set; call inside `access_change_set`."""
    return create_membership(
        session,
        MembershipInput(
            tenant_id=tenant_id,
            person_id=person_id,
            role_id=role_id,
            created_at=SEED_TIME,
            ended_at=ended_at,
        ),
    )


def change_membership(
    session: Session,
    tenant_id: UUID,
    person_id: UUID,
    *,
    role_id: UUID | None = None,
    ended: bool = False,
) -> None:
    """Moves the person's active membership to `role_id`, or ends it now.

    Call inside `access_change_set`.
    """
    values: dict[str, Any] = {"ended_at": func.now()} if ended else {}
    if role_id is not None:
        values["role_id"] = role_id
    session.execute(
        update(Membership)
        .where(
            Membership.tenant_id == tenant_id,
            Membership.person_id == person_id,
            Membership.ended_at.is_(None),
        )
        .values(**values)
    )


def commit_membership_change(
    database: str,
    tenant_id: UUID,
    person_id: UUID,
    *,
    role_id: UUID | None = None,
    ended: bool = False,
) -> None:
    """As `change_membership`, in an access change set of its own, committed."""
    with harness.admin_session(database) as session:
        with access_change_set(session, tenant_id, f"member-{uuid4()}"):
            change_membership(session, tenant_id, person_id, role_id=role_id, ended=ended)
        session.commit()


def end_assignments(
    session: Session,
    tenant_id: UUID,
    person_id: UUID,
    *,
    roadmap_id: UUID | None = None,
    ended_at: datetime | None = None,
) -> None:
    """Ends the person's active assignments, or only that to `roadmap_id` when given.

    At `ended_at`, or now. Call inside `access_change_set`, or an access change set of the
    session's own.
    """
    where = [
        RoadmapAssignment.tenant_id == tenant_id,
        RoadmapAssignment.person_id == person_id,
        RoadmapAssignment.ended_at.is_(None),
    ]
    if roadmap_id is not None:
        where.append(RoadmapAssignment.roadmap_id == roadmap_id)
    session.execute(
        update(RoadmapAssignment)
        .where(*where)
        .values(ended_at=func.now() if ended_at is None else ended_at)
    )


def scratch(tenant_id: UUID, roadmap_id: UUID, person_id: UUID) -> RoadmapScratch:
    """A person's scratch of the roadmap, of no edits, for the session to add."""
    return RoadmapScratch(
        tenant_id=tenant_id,
        roadmap_id=roadmap_id,
        person_id=person_id,
        schema_version=1,
        base_revision=1,
        payload={"roadmap": {}},
    )


def disable_person(session: Session, person_id: UUID) -> None:
    """Disables the person now, as the platform's operator would."""
    session.execute(update(Person).where(Person.id == person_id).values(disabled_at=func.now()))


def invitation(  # noqa: PLR0913 - one keyword per invitation state
    session: Session,
    tenant_id: UUID,
    role_id: UUID,
    email: str,
    *,
    invited_by: UUID | None = None,
    platform_execution_id: str | None = None,
    revoked_by: UUID | None = None,
    redeemed_by: UUID | None = None,
    issued_at: datetime | None = None,
    provider: str = "local_mock",
    invitation_id: UUID | None = None,
    raw_token: str | None = None,
) -> Invitation:
    """An invitation issued now (or at `issued_at`) for seven days, revoked or redeemed then.

    Issued by `invited_by`, or by the platform job `platform_execution_id`, revoked or
    redeemed by the person given; its token is `raw_token`, or a random one. Call inside
    `access_change_set`.
    """
    now = issued_at or datetime.now(UTC)
    return create_invitation(
        session,
        InvitationInput(
            tenant_id=tenant_id,
            email=email,
            role_id=role_id,
            raw_token=raw_token or f"token-{uuid4().hex}",
            created_at=now,
            expires_at=now + INVITATION_LIFETIME,
            provider=provider,
            invited_by_person_id=invited_by,
            issued_by_platform_execution_id=platform_execution_id,
            revoked_at=None if revoked_by is None else now,
            revoked_by_person_id=revoked_by,
            redeemed_at=None if redeemed_by is None else now,
            redeemed_by_person_id=redeemed_by,
            invitation_id=invitation_id,
        ),
    )


def family(
    session: Session,
    tenant_id: UUID,
    name_en: str,
    *,
    name_cy: str | None = None,
    family_id: UUID | None = None,
) -> Family:
    """An active family with a fixed colour; call inside `lists_change_set`."""
    return create_family(
        session,
        FamilyInput(
            tenant_id=tenant_id,
            name_en=name_en,
            name_cy=name_cy,
            colour="#12a3c9",
            created_at=SEED_TIME,
            family_id=family_id,
        ),
    )


def category(  # noqa: PLR0913 - one keyword per field a test sets
    session: Session,
    tenant_id: UUID,
    name_en: str,
    position: int = 1,
    *,
    name_cy: str | None = None,
    category_id: UUID | None = None,
) -> Category:
    """An active category keyed by its name's slug; call inside `lists_change_set`."""
    return create_category(
        session,
        CategoryInput(
            tenant_id=tenant_id,
            key=slug(name_en),
            position=position,
            name_en=name_en,
            name_cy=name_cy,
            created_at=SEED_TIME,
            category_id=category_id,
        ),
    )


def organisation(  # noqa: PLR0913 - one keyword per field a test sets
    session: Session,
    tenant_id: UUID,
    abbreviation: str,
    *,
    key: str | None = None,
    abbreviation_cy: str | None = None,
    short_name_cy: str | None = None,
    name_en: str | None = None,
    name_cy: str | None = None,
    national: bool = False,
    retired_at: datetime | None = None,
    organisation_id: UUID | None = None,
) -> Organisation:
    """An organisation keyed by `key`, or its abbreviation in lower case.

    Call inside `lists_change_set`.
    """
    return create_organisation(
        session,
        OrganisationInput(
            tenant_id=tenant_id,
            key=key or abbreviation.lower(),
            abbreviation_en=abbreviation,
            abbreviation_cy=abbreviation_cy,
            short_name_en=f"{abbreviation} short",
            short_name_cy=short_name_cy,
            name_en=name_en or f"{abbreviation} organisation",
            name_cy=name_cy,
            national=national,
            retired_at=retired_at,
            created_at=SEED_TIME,
            organisation_id=organisation_id,
        ),
    )


def tag(
    session: Session,
    tenant_id: UUID,
    name_en: str,
    *,
    name_cy: str | None = None,
    retired_at: datetime | None = None,
) -> Tag:
    """A tag, active unless `retired_at` is given; call inside `lists_change_set`."""
    return create_tag(
        session,
        TagInput(
            tenant_id=tenant_id,
            name_en=name_en,
            name_cy=name_cy,
            retired_at=retired_at,
            created_at=SEED_TIME,
        ),
    )


@contextmanager
def roadmap_change_set(  # noqa: PLR0913 - one keyword per optional change-set field
    session: Session,
    tenant_id: UUID,
    roadmap_id: UUID,
    key: str,
    *,
    kind: SystemRoadmapChangeKind = "import",
    note: str | None = None,
) -> Generator[UUID]:
    """A signed-off `'system'` change set on one roadmap around the writes in its block."""
    with system_roadmap_change_set(
        session,
        tenant_id,
        roadmap_id,
        ChangeSetRequest.seeded(TEST_SEED, key, note=note),
        kind=kind,
    ) as change_set_id:
        yield change_set_id


def roadmap(  # noqa: PLR0913 - one keyword per field a test sets
    session: Session,
    tenant_id: UUID,
    slug: str,
    *,
    title_cy: str | None = None,
    family_id: UUID | None = None,
    category_id: UUID | None = None,
    published: bool = False,
    roadmap_id: UUID | None = None,
) -> Roadmap:
    """A roadmap titled after its slug, made in a `'system'` import change set of its own.

    `published` publishes it after, at revision 2, in a `'publish'` change set of its own.
    """
    roadmap_id = roadmap_id or uuid7()
    with roadmap_change_set(session, tenant_id, roadmap_id, f"roadmap:{slug}"):
        row = create_roadmap(
            session,
            RoadmapInput(
                tenant_id=tenant_id,
                roadmap_id=roadmap_id,
                short_name=slug.title(),
                slug=slug,
                title_en=f"{slug.title()} roadmap",
                title_cy=title_cy,
                family_id=family_id,
                category_id=category_id,
                created_at=SEED_TIME,
            ),
        )
    if published:
        publish(session, tenant_id, roadmap_id, f"publish:{slug}")
        # Publishing moved its revision in the database.
        session.refresh(row)
    return row


def snapshot_at(session: Session, roadmap_id: UUID, revision: int) -> UUID:
    """The snapshot id stored by `roadmap_id`'s change set at `revision`."""
    return session.scalars(
        select(Snapshot.id)
        .join(ChangeSet, ChangeSet.id == Snapshot.change_set_id)
        .where(
            ChangeSet.scope == "roadmap",
            ChangeSet.scope_id == roadmap_id,
            ChangeSet.revision == revision,
        )
    ).one()


def snapshot_created_at(session: Session, snapshot_id: UUID) -> datetime:
    """The `snapshots.created_at` timestamp stored for `snapshot_id`."""
    return session.scalars(select(Snapshot.created_at).where(Snapshot.id == snapshot_id)).one()


def publish_snapshot(  # noqa: PLR0913 - one parameter per publication input
    session: Session,
    tenant_id: UUID,
    roadmap_id: UUID,
    snapshot_id: UUID,
    key: str,
    *,
    published_at: datetime | None = None,
) -> Publication:
    """Publishes `snapshot_id` of `roadmap_id` in a `'system'` `'publish'` change set.

    Ends the roadmap's active publication first, as publishing again does, at `published_at`
    (or `SEED_TIME`) or, for one published later (by the app, at its time), at that time.
    """
    with roadmap_change_set(session, tenant_id, roadmap_id, key, kind="publish") as change_set_id:
        active = _active_publication(session, tenant_id, roadmap_id)
        at = SEED_TIME if published_at is None else published_at
        if active is not None:
            at = max(at, active.published_at)
            end_publication(session, active, ended_by_change_set_id=change_set_id, ended_at=at)
        return create_publication(
            session,
            PublicationInput(
                tenant_id=tenant_id,
                roadmap_id=roadmap_id,
                snapshot_id=snapshot_id,
                published_by_change_set_id=change_set_id,
                published_at=at,
            ),
        )


def publish(session: Session, tenant_id: UUID, roadmap_id: UUID, key: str) -> Publication:
    """The roadmap's latest snapshot published in a `'system'` `'publish'` change set.

    Ends the roadmap's active publication first, as publishing again does, at `SEED_TIME`
    or, for one published later (by the app, at its time), at that time.
    """
    return publish_snapshot(
        session,
        tenant_id,
        roadmap_id,
        latest_roadmap_snapshot_id(session, tenant_id, roadmap_id),
        key,
    )


def unpublish(
    session: Session,
    tenant_id: UUID,
    roadmap_id: UUID,
    key: str,
    *,
    ended_at: datetime | None = None,
) -> None:
    """Ends the roadmap's active publication in a `'system'` `'unpublish'` change set."""
    with roadmap_change_set(session, tenant_id, roadmap_id, key, kind="unpublish") as change_set_id:
        active = _active_publication(session, tenant_id, roadmap_id)
        if active is None:
            msg = "Roadmap has no active publication to unpublish."
            raise ValueError(msg)
        at = SEED_TIME if ended_at is None else ended_at
        end_publication(
            session,
            active,
            ended_by_change_set_id=change_set_id,
            ended_at=max(at, active.published_at),
        )


def _active_publication(session: Session, tenant_id: UUID, roadmap_id: UUID) -> Publication | None:
    return session.scalars(
        select(Publication).where(
            Publication.tenant_id == tenant_id,
            Publication.roadmap_id == roadmap_id,
            Publication.ended_at.is_(None),
        )
    ).one_or_none()


def save(
    session: Session,
    tenant_id: UUID,
    roadmap_id: UUID,
    key: str,
    *,
    note: str | None = None,
) -> tuple[UUID, int]:
    """A newer snapshot of the roadmap in a `'system'` `'save'` change set.

    Returns `(snapshot_id, revision)`.
    """
    return save_as(
        session,
        tenant_id,
        roadmap_id,
        key,
        actor_kind="system",
        actor_ref="seed",
        note=note,
    )


def save_as(  # noqa: PLR0913 - one keyword per change-set actor attribute
    session: Session,
    tenant_id: UUID,
    roadmap_id: UUID,
    key: str,
    *,
    actor_kind: SnapshotAuthorKind,
    actor_person_id: UUID | None = None,
    actor_ref: str | None = None,
    note: str | None = None,
) -> tuple[UUID, int]:
    """Saves a new snapshot with explicit actor attributes, returning `(snapshot_id, revision)`."""
    with internal_roadmap_change_set(
        session,
        tenant_id,
        roadmap_id,
        ChangeSetRequest.seeded(TEST_SEED, key, note=note),
        kind="save",
        actor_kind=actor_kind,
        actor_person_id=actor_person_id,
        actor_ref=actor_ref,
    ) as change_set_id:
        session.get_one(Roadmap, roadmap_id).title_en = f"Saved {key}"
        session.flush()
    snapshot_id, revision = session.execute(
        select(Snapshot.id, ChangeSet.revision)
        .join(ChangeSet, ChangeSet.id == Snapshot.change_set_id)
        .where(Snapshot.change_set_id == change_set_id)
    ).one()
    return snapshot_id, int(revision)


def retire(session: Session, tenant_id: UUID, roadmap_id: UUID, key: str) -> None:
    """The roadmap retired at `SEED_TIME` in a `'system'` `'retire'` change set.

    Ends its active publication in the same change set, as sign-off requires, at
    `SEED_TIME` or, for one published later, at that time.
    """
    with roadmap_change_set(session, tenant_id, roadmap_id, key, kind="retire") as change_set_id:
        active = _active_publication(session, tenant_id, roadmap_id)
        if active is not None:
            end_publication(
                session,
                active,
                ended_by_change_set_id=change_set_id,
                ended_at=max(SEED_TIME, active.published_at),
            )
        session.get_one(Roadmap, roadmap_id).retired_at = SEED_TIME
        session.flush()


def unassign(session: Session, tenant_id: UUID, person_id: UUID, key: str) -> None:
    """Ends each of the person's active roadmap assignments in the tenant, at `SEED_TIME`."""
    with access_change_set(session, tenant_id, key):
        end_assignments(session, tenant_id, person_id, ended_at=SEED_TIME)


def roadmap_assignment(
    session: Session, tenant_id: UUID, roadmap_id: UUID, person_id: UUID
) -> RoadmapAssignment:
    """An active assignment of the person to the roadmap; call inside `access_change_set`."""
    return create_roadmap_assignment(
        session,
        RoadmapAssignmentInput(
            assignment_id=uuid7(),
            tenant_id=tenant_id,
            roadmap_id=roadmap_id,
            person_id=person_id,
            created_at=SEED_TIME,
        ),
    )


def roadmap_item(  # noqa: PLR0913 - one keyword per field a test sets
    session: Session,
    tenant_id: UUID,
    roadmap_id: UUID,
    placement: str,
    position: int,
    *,
    title_en: str | None = None,
    tag_ids: Iterable[UUID] = (),
    organisation_ids: Iterable[UUID] = (),
    **fields: str,
) -> RoadmapItem:
    """An item titled after its place, with its links; call inside `roadmap_change_set`.

    `fields` sets its other text, by column (`title_cy`, `details_en`, `phase_cy`, …).
    """
    data = RoadmapItemInput(
        tenant_id=tenant_id,
        roadmap_id=roadmap_id,
        placement=placement,
        position=position,
        title_en=title_en or f"{placement} {position}",
        created_at=SEED_TIME,
    )
    row = create_roadmap_item(session, replace(data, **fields))
    for tag_id in tag_ids:
        item_tag(session, row, tag_id)
    for organisation_id in organisation_ids:
        item_organisation(session, row, organisation_id)
    return row


def item_tag(session: Session, item: RoadmapItem, tag_id: UUID) -> ItemTag:
    """The tag `tag_id` on `item`; call inside `roadmap_change_set` on its roadmap."""
    return create_item_tag(
        session,
        ItemTagInput(
            tenant_id=item.tenant_id,
            roadmap_id=item.roadmap_id,
            item_id=item.id,
            tag_id=tag_id,
            created_at=SEED_TIME,
        ),
    )


def item_organisation(
    session: Session, item: RoadmapItem, organisation_id: UUID
) -> ItemOrganisation:
    """The organisation on `item`; call inside `roadmap_change_set` on its roadmap."""
    return create_item_organisation(
        session,
        ItemOrganisationInput(
            tenant_id=item.tenant_id,
            roadmap_id=item.roadmap_id,
            item_id=item.id,
            organisation_id=organisation_id,
            created_at=SEED_TIME,
        ),
    )
