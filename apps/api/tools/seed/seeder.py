"""Deterministic seeder for access, lists, roadmaps, their items, assignments and publications.

Access (`STY-093`), lists (`STY-115`, with organisations and tags from `STY-130`), roadmaps
(`STY-116`) with their items (`STY-136`), roadmap assignments (`STY-127`) and publications
(`STY-140`), each lists and roadmap change set but a publish storing its snapshot.
"""

import os
from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Final, Literal
from uuid import UUID

from sqlalchemy.orm import Session

from roadmaps_api.authz import ShippedRoleKey
from roadmaps_api.models import (
    Invitation,
    Membership,
    Person,
    PlatformAuditLog,
    Publication,
    Roadmap,
    RoadmapAssignment,
    RoadmapItem,
    Role,
    Tenant,
)
from tools.local_db import truncate_public_tables
from tools.seed.deterministic import (
    ANCHOR_TIME,
    DEFAULT_SEED,
    derive_invitation_token,
    deterministic_uuidv7,
)
from tools.seed.factories import (
    CategoryInput,
    ChangeSetRequest,
    FamilyInput,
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
    TagInput,
    create_category,
    create_family,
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
    create_shipped_roles,
    create_tag,
    create_tenant,
    end_publication,
    latest_roadmap_snapshot_id,
    person_access_change_set,
    person_roadmap_change_set,
    system_access_change_set,
    system_lists_change_set,
    system_roadmap_change_set,
)
from tools.seed.guards import (
    assert_superuser,
    create_pinned_admin_engine,
    validate_seed_environment,
)
from tools.seed.lists import TENANT_LISTS
from tools.seed.personas import (
    CWM_AUR_SLUG,
    DHCW_SLUG,
    LOCAL_MOCK_ISSUER,
    NAMED_PERSONAS,
    TENANT_SPECS,
)
from tools.seed.roadmaps import (
    TENANT_ROADMAPS,
    Bilingual,
    RoadmapItemSpec,
    RoadmapSave,
    RoadmapSpec,
    TenantRoadmapsSpec,
)
from tools.seed.welsh import create_faker, example_email, welsh_name_parts

INVITATION_LIFETIME: Final = timedelta(days=7)

# Extra Faker-generated members per tenant: (tenant_slug, email_domain, role_key).
_GENERATED_MEMBER_SLOTS: Final[tuple[tuple[str, str, ShippedRoleKey], ...]] = (
    (DHCW_SLUG, "dhcw.example", ShippedRoleKey.PRODUCT_LEAD),
    (DHCW_SLUG, "dhcw.example", ShippedRoleKey.PRODUCT_LEAD),
    (DHCW_SLUG, "dhcw.example", ShippedRoleKey.VIEWER),
    (DHCW_SLUG, "dhcw.example", ShippedRoleKey.VIEWER),
    (CWM_AUR_SLUG, "cwm-aur.example", ShippedRoleKey.PRODUCT_LEAD),
    (CWM_AUR_SLUG, "cwm-aur.example", ShippedRoleKey.VIEWER),
)


@dataclass(frozen=True)
class SeededTenant:
    id: UUID
    slug: str
    name_en: str
    name_cy: str


@dataclass(frozen=True)
class SeededPerson:
    id: UUID
    key: str
    display_name: str
    email: str
    issuer: str
    subject: str
    summary_roles: tuple[str, ...]


@dataclass(frozen=True)
class SeededInvitation:
    id: UUID
    tenant_slug: str
    email: str
    role_key: ShippedRoleKey
    status: Literal["pending", "revoked", "expired"]
    raw_token: str
    expires_at: datetime


@dataclass(frozen=True)
class SeedResult:
    seed: int
    tenants: tuple[SeededTenant, ...]
    personas: tuple[SeededPerson, ...]
    generated_member_count: int
    invitations: tuple[SeededInvitation, ...]


@dataclass(frozen=True)
class _GeneratedMember:
    tenant_slug: str
    role_key: ShippedRoleKey
    person: Person


@dataclass(frozen=True)
class _InvitationSpec:
    label: str
    email: str
    role_key: ShippedRoleKey
    status: Literal["pending", "revoked", "expired"]
    created_at: datetime
    expires_at: datetime
    id_anchor: datetime


@dataclass(frozen=True)
class _AuditEntry:
    key: str
    action: str
    target_type: str
    target_id: UUID
    reason: str | None
    details: dict[str, str]
    occurred_at: datetime


@dataclass(frozen=True)
class _TenantListIds:
    """A tenant's seeded lists: organisations by code, the others by English name."""

    families: dict[str, UUID]
    categories: dict[str, UUID]
    organisations: dict[str, UUID]
    tags: dict[str, UUID]


@dataclass(frozen=True)
class _SeedContext:
    session: Session
    seed: int
    now: datetime
    tenants: dict[str, Tenant]
    named_people: dict[str, Person]
    generated_members: list[_GeneratedMember]


def _seed_tenants(session: Session) -> dict[str, Tenant]:
    tenants: dict[str, Tenant] = {}
    for index, spec in enumerate(TENANT_SPECS):
        created_at = ANCHOR_TIME + timedelta(minutes=index)
        tenants[spec.slug] = create_tenant(
            session,
            spec,
            created_at=created_at,
            tenant_id=deterministic_uuidv7(f"tenant:{spec.slug}", created_at),
        )
    return tenants


def _seed_named_personas(session: Session) -> dict[str, Person]:
    people: dict[str, Person] = {}
    for index, spec in enumerate(NAMED_PERSONAS):
        created_at = ANCHOR_TIME + timedelta(minutes=10 + index)
        disabled_at = created_at + timedelta(days=3) if spec.disabled else None
        last_sign_in_at = None if spec.disabled else created_at + timedelta(hours=1)
        person, _identity = create_person_with_identity(
            session,
            PersonInput(
                display_name=spec.display_name,
                email=spec.email,
                subject=spec.subject,
                issuer=spec.issuer,
                created_at=created_at,
                disabled_at=disabled_at,
                last_sign_in_at=last_sign_in_at,
                person_id=deterministic_uuidv7(f"person:{spec.key}", created_at),
                identity_id=deterministic_uuidv7(f"identity:{spec.key}", created_at),
            ),
        )
        people[spec.key] = person
    return people


def _seed_generated_members(session: Session, *, seed: int) -> list[_GeneratedMember]:
    faker = create_faker(seed)
    generated: list[_GeneratedMember] = []
    for index, (tenant_slug, domain, role_key) in enumerate(_GENERATED_MEMBER_SLOTS, start=1):
        created_at = ANCHOR_TIME + timedelta(minutes=30 + index)
        given, family = welsh_name_parts(faker)
        email = example_email(given, family, index=index, domain=domain)
        subject = f"local-generated-{seed}-{tenant_slug}-{index:02d}"
        person, _identity = create_person_with_identity(
            session,
            PersonInput(
                display_name=f"{given} {family}",
                email=email,
                subject=subject,
                issuer=LOCAL_MOCK_ISSUER,
                created_at=created_at,
                last_sign_in_at=created_at + timedelta(hours=2),
                person_id=deterministic_uuidv7(
                    f"generated-person:{seed}:{tenant_slug}:{index}", created_at
                ),
                identity_id=deterministic_uuidv7(
                    f"generated-identity:{seed}:{tenant_slug}:{index}", created_at
                ),
            ),
        )
        generated.append(
            _GeneratedMember(tenant_slug=tenant_slug, role_key=role_key, person=person)
        )
    return generated


def _seed_tenant_bootstrap(
    ctx: _SeedContext,
    tenant_slug: str,
    *,
    minute_offset: int,
) -> tuple[dict[ShippedRoleKey, Role], dict[str, Membership]]:
    tenant = ctx.tenants[tenant_slug]
    role_ts = ANCHOR_TIME + timedelta(minutes=50 + minute_offset)
    memberships_by_persona: dict[str, Membership] = {}
    with system_access_change_set(
        ctx.session,
        tenant.id,
        ChangeSetRequest.seeded(
            ctx.seed,
            f"seed:{tenant.slug}:bootstrap",
            note=f"Bootstrap {tenant.slug} shipped roles and initial memberships",
        ),
    ):
        roles = create_shipped_roles(
            ctx.session,
            tenant_id=tenant.id,
            created_at=role_ts,
            role_id_for=lambda key: deterministic_uuidv7(f"role:{tenant.slug}:{key}", role_ts),
            permission_id_for=lambda key, perm: deterministic_uuidv7(
                f"role-permission:{tenant.slug}:{key}:{perm}", role_ts
            ),
        )
        for index, spec in enumerate(NAMED_PERSONAS):
            for membership_tenant, role_key in spec.memberships:
                if membership_tenant != tenant.slug:
                    continue
                member_ts = role_ts + timedelta(seconds=10 + index)
                memberships_by_persona[spec.key] = create_membership(
                    ctx.session,
                    MembershipInput(
                        tenant_id=tenant.id,
                        person_id=ctx.named_people[spec.key].id,
                        role_id=roles[role_key].id,
                        created_at=member_ts,
                        membership_id=deterministic_uuidv7(
                            f"membership:{tenant.slug}:{spec.key}", member_ts
                        ),
                    ),
                )
        for index, member in enumerate(ctx.generated_members, start=1):
            if member.tenant_slug != tenant.slug:
                continue
            member_ts = role_ts + timedelta(minutes=1, seconds=index)
            create_membership(
                ctx.session,
                MembershipInput(
                    tenant_id=tenant.id,
                    person_id=member.person.id,
                    role_id=roles[member.role_key].id,
                    created_at=member_ts,
                    membership_id=deterministic_uuidv7(
                        f"generated-membership:{ctx.seed}:{tenant.slug}:{index}", member_ts
                    ),
                ),
            )
    return roles, memberships_by_persona


def _create_spec_invitation(
    ctx: _SeedContext,
    tenant: Tenant,
    roles: dict[ShippedRoleKey, Role],
    admin: Person,
    spec: _InvitationSpec,
) -> tuple[Invitation, SeededInvitation]:
    raw_token = derive_invitation_token(ctx.seed, spec.label)
    invitation = create_invitation(
        ctx.session,
        InvitationInput(
            tenant_id=tenant.id,
            email=spec.email,
            role_id=roles[spec.role_key].id,
            raw_token=raw_token,
            invited_by_person_id=admin.id,
            created_at=spec.created_at,
            expires_at=spec.expires_at,
            invitation_id=deterministic_uuidv7(f"invitation:{spec.label}", spec.id_anchor),
        ),
    )
    seeded = SeededInvitation(
        id=invitation.id,
        tenant_slug=tenant.slug,
        email=invitation.email,
        role_key=spec.role_key,
        status=spec.status,
        raw_token=raw_token,
        expires_at=invitation.expires_at,
    )
    return invitation, seeded


def _end_tenant_memberships(
    tenant_slug: str,
    memberships: dict[str, Membership],
    ended_at: datetime,
) -> None:
    for persona_spec in NAMED_PERSONAS:
        if tenant_slug in persona_spec.ended_in_tenants:
            ended_membership = memberships[persona_spec.key]
            ended_membership.ended_at = ended_at
            ended_membership.updated_at = ended_at


def _seed_dhcw_admin_actions(
    ctx: _SeedContext,
    dhcw_roles: dict[ShippedRoleKey, Role],
    dhcw_memberships: dict[str, Membership],
) -> list[SeededInvitation]:
    dhcw = ctx.tenants[DHCW_SLUG]
    dhcw_admin = ctx.named_people["dhcw_admin_primary"]
    expired_created = ANCHOR_TIME + timedelta(hours=2)
    revoked_created = ANCHOR_TIME + timedelta(hours=2, minutes=5)
    pending_anchor = ANCHOR_TIME + timedelta(hours=2, minutes=10)

    specs = (
        _InvitationSpec(
            label="dhcw:pending",
            email="invite.pending@dhcw.example",
            role_key=ShippedRoleKey.PRODUCT_LEAD,
            status="pending",
            created_at=ctx.now,
            expires_at=ctx.now + INVITATION_LIFETIME,
            id_anchor=pending_anchor,
        ),
        _InvitationSpec(
            label="dhcw:revoked",
            email="invite.revoked@dhcw.example",
            role_key=ShippedRoleKey.VIEWER,
            status="revoked",
            created_at=revoked_created,
            expires_at=revoked_created + INVITATION_LIFETIME,
            id_anchor=revoked_created,
        ),
        _InvitationSpec(
            label="dhcw:expired",
            email="invite.expired@dhcw.example",
            role_key=ShippedRoleKey.PRODUCT_LEAD,
            status="expired",
            created_at=expired_created,
            expires_at=expired_created + INVITATION_LIFETIME,
            id_anchor=expired_created,
        ),
    )

    created_invitations: list[tuple[_InvitationSpec, Invitation]] = []
    seeded: list[SeededInvitation] = []
    with person_access_change_set(
        ctx.session,
        dhcw.id,
        dhcw_admin.id,
        ChangeSetRequest.seeded(
            ctx.seed,
            "seed:dhcw:invitations",
            note="Seed DHCW sample invitations",
        ),
    ):
        for spec in specs:
            row, summary = _create_spec_invitation(ctx, dhcw, dhcw_roles, dhcw_admin, spec)
            created_invitations.append((spec, row))
            seeded.append(summary)

    action_ts = revoked_created + timedelta(hours=2)
    with person_access_change_set(
        ctx.session,
        dhcw.id,
        dhcw_admin.id,
        ChangeSetRequest.seeded(
            ctx.seed,
            "seed:dhcw:revoke-and-end",
            note="Revoke sample invitation and end sample membership",
        ),
    ):
        for spec, invitation in created_invitations:
            if spec.status == "revoked":
                invitation.revoked_at = action_ts
                invitation.updated_at = action_ts
                invitation.revoked_by_kind = "person"
                invitation.revoked_by_person_id = dhcw_admin.id
        _end_tenant_memberships(DHCW_SLUG, dhcw_memberships, action_ts)

    return seeded


def _seed_cwm_aur_admin_actions(
    ctx: _SeedContext,
    cwm_aur_roles: dict[ShippedRoleKey, Role],
    cwm_aur_memberships: dict[str, Membership],
) -> SeededInvitation:
    cwm_aur = ctx.tenants[CWM_AUR_SLUG]
    cwm_aur_admin = ctx.named_people["cwm_aur_admin"]
    action_ts = ANCHOR_TIME + timedelta(hours=3)
    spec = _InvitationSpec(
        label="cwm-aur:pending",
        email="invite.pending@cwm-aur.example",
        role_key=ShippedRoleKey.PRODUCT_LEAD,
        status="pending",
        created_at=ctx.now,
        expires_at=ctx.now + INVITATION_LIFETIME,
        id_anchor=action_ts,
    )
    with person_access_change_set(
        ctx.session,
        cwm_aur.id,
        cwm_aur_admin.id,
        ChangeSetRequest.seeded(
            ctx.seed,
            "seed:cwm-aur:invitations",
            note="Seed Cwm Aur sample invitation and end any ended sample memberships",
        ),
    ):
        _row, summary = _create_spec_invitation(ctx, cwm_aur, cwm_aur_roles, cwm_aur_admin, spec)
        _end_tenant_memberships(CWM_AUR_SLUG, cwm_aur_memberships, action_ts)
    return summary


def _seed_tenant_lists(
    ctx: _SeedContext, tenant_slug: str, *, minute_offset: int
) -> _TenantListIds:
    """One `'system'` lists change set writing the tenant's four lists, all active."""
    tenant = ctx.tenants[tenant_slug]
    spec = TENANT_LISTS[tenant_slug]
    created_at = ANCHOR_TIME + timedelta(hours=1, minutes=minute_offset)
    ids = _TenantListIds(families={}, categories={}, organisations={}, tags={})
    with system_lists_change_set(
        ctx.session,
        tenant.id,
        ChangeSetRequest.seeded(
            ctx.seed,
            f"seed:{tenant.slug}:lists",
            note=f"Seed {tenant.slug} lists",
        ),
    ):
        for index, family in enumerate(spec.families):
            ids.families[family.name_en] = create_family(
                ctx.session,
                FamilyInput(
                    tenant_id=tenant.id,
                    name_en=family.name_en,
                    name_cy=family.name_cy,
                    colour=family.colour,
                    created_at=created_at,
                    family_id=deterministic_uuidv7(
                        f"family:{tenant.slug}:{index}", created_at + timedelta(seconds=index)
                    ),
                ),
            ).id
        for index, category in enumerate(spec.categories):
            ids.categories[category.name_en] = create_category(
                ctx.session,
                CategoryInput(
                    tenant_id=tenant.id,
                    key=category.key,
                    position=index + 1,
                    name_en=category.name_en,
                    name_cy=category.name_cy,
                    created_at=created_at,
                    category_id=deterministic_uuidv7(
                        f"category:{tenant.slug}:{index}", created_at + timedelta(seconds=index)
                    ),
                ),
            ).id
        for index, organisation in enumerate(spec.organisations):
            ids.organisations[organisation.code] = create_organisation(
                ctx.session,
                OrganisationInput(
                    tenant_id=tenant.id,
                    code=organisation.code,
                    short_name=organisation.short_name,
                    name_en=organisation.name_en,
                    name_cy=organisation.name_cy,
                    national=organisation.national,
                    created_at=created_at,
                    organisation_id=deterministic_uuidv7(
                        f"organisation:{tenant.slug}:{index}",
                        created_at + timedelta(seconds=index),
                    ),
                ),
            ).id
        for index, tag in enumerate(spec.tags):
            ids.tags[tag.name_en] = create_tag(
                ctx.session,
                TagInput(
                    tenant_id=tenant.id,
                    name_en=tag.name_en,
                    name_cy=tag.name_cy,
                    created_at=created_at,
                    tag_id=deterministic_uuidv7(
                        f"tag:{tenant.slug}:{index}", created_at + timedelta(seconds=index)
                    ),
                ),
            ).id
    return ids


def _pair(value: Bilingual | None) -> tuple[str | None, str | None]:
    return (None, None) if value is None else (value.en, value.cy)


def _roadmap_input(
    tenant: Tenant, spec: RoadmapSpec, lists: _TenantListIds, *, roadmap_id: UUID, at: datetime
) -> RoadmapInput:
    status_en, status_cy = _pair(spec.status_label)
    vision_en, vision_cy = _pair(spec.vision)
    service_en, service_cy = _pair(spec.service_description)
    return RoadmapInput(
        tenant_id=tenant.id,
        roadmap_id=roadmap_id,
        short_name=spec.short_name,
        slug=spec.slug,
        title_en=spec.title.en,
        title_cy=spec.title.cy,
        family_id=None if spec.family is None else lists.families[spec.family],
        category_id=None if spec.category is None else lists.categories[spec.category],
        status_label_en=status_en,
        status_label_cy=status_cy,
        product_lead=spec.product_lead,
        last_updated=spec.last_updated,
        vision_en=vision_en,
        vision_cy=vision_cy,
        service_description_en=service_en,
        service_description_cy=service_cy,
        created_at=at,
    )


@dataclass
class _SeededRoadmap:
    """A seeded roadmap's row, its items' rows by key and its active publication, if any.

    Its saves add to its items.
    """

    row: Roadmap
    items: dict[str, RoadmapItem] = field(default_factory=dict)
    publication: Publication | None = None


def _seed_roadmap_items(  # noqa: PLR0913 - the roadmap's tenant, lists and items to place
    ctx: _SeedContext,
    tenant: Tenant,
    seeded: _SeededRoadmap,
    items: tuple[RoadmapItemSpec, ...],
    lists: _TenantListIds,
    *,
    at: datetime,
) -> None:
    """Adds each item after the roadmap's others in its placement, its links in written order.

    Call inside a change set open on the roadmap; each id derives from the item's key.
    """
    roadmap = seeded.row
    placed = Counter(row.placement for row in seeded.items.values())
    for item in items:
        placed[item.placement] += 1
        key = f"{tenant.slug}:{roadmap.slug}:{item.key}"
        description_en, description_cy = _pair(item.description)
        outcome_en, outcome_cy = _pair(item.expected_outcome)
        phase_en, phase_cy = _pair(item.phase)
        details_en, details_cy = _pair(item.details)
        row = create_roadmap_item(
            ctx.session,
            RoadmapItemInput(
                tenant_id=tenant.id,
                roadmap_id=roadmap.id,
                placement=item.placement,
                position=placed[item.placement],
                title_en=item.title.en,
                title_cy=item.title.cy,
                description_en=description_en,
                description_cy=description_cy,
                expected_outcome_en=outcome_en,
                expected_outcome_cy=outcome_cy,
                phase_en=phase_en,
                phase_cy=phase_cy,
                details_en=details_en,
                details_cy=details_cy,
                created_at=at,
                item_id=deterministic_uuidv7(f"roadmap-item:{key}", at),
            ),
        )
        # Each link's id is 1 ms after the one before it, so reading links in id order gives
        # the order written, which for some items is not alphabetical (`STY-136` S2).
        for index, tag in enumerate(item.tags):
            create_item_tag(
                ctx.session,
                ItemTagInput(
                    tenant_id=tenant.id,
                    roadmap_id=roadmap.id,
                    item_id=row.id,
                    tag_id=lists.tags[tag],
                    created_at=at,
                    item_tag_id=deterministic_uuidv7(
                        f"item-tag:{key}:{tag}", at + timedelta(milliseconds=index)
                    ),
                ),
            )
        for index, code in enumerate(item.organisations):
            create_item_organisation(
                ctx.session,
                ItemOrganisationInput(
                    tenant_id=tenant.id,
                    roadmap_id=roadmap.id,
                    item_id=row.id,
                    organisation_id=lists.organisations[code],
                    created_at=at,
                    item_organisation_id=deterministic_uuidv7(
                        f"item-organisation:{key}:{code}", at + timedelta(milliseconds=index)
                    ),
                ),
            )
        seeded.items[item.key] = row


def _seed_roadmap_assignments(
    ctx: _SeedContext,
    tenant: Tenant,
    spec: TenantRoadmapsSpec,
    roadmaps: dict[str, _SeededRoadmap],
    *,
    at: datetime,
) -> None:
    """The tenant's admin assigns each lead, then ends those the spec ends.

    Each in a person-scoped access change set of its own, so an ended assignment was once
    active (`STY-127` S4, D4).
    """
    admin_id = ctx.named_people[spec.assigned_by].id
    ended: list[RoadmapAssignment] = []
    with person_access_change_set(
        ctx.session,
        tenant.id,
        admin_id,
        ChangeSetRequest.seeded(
            ctx.seed, f"seed:{tenant.slug}:assignments", note=f"Assign {tenant.slug} leads"
        ),
    ):
        for index, assignment in enumerate(spec.assignments):
            assigned_at = at + timedelta(seconds=index)
            row = create_roadmap_assignment(
                ctx.session,
                RoadmapAssignmentInput(
                    tenant_id=tenant.id,
                    roadmap_id=roadmaps[assignment.slug].row.id,
                    person_id=ctx.named_people[assignment.persona_key].id,
                    created_at=assigned_at,
                    assignment_id=deterministic_uuidv7(
                        f"roadmap-assignment:{tenant.slug}:{assignment.slug}:"
                        f"{assignment.persona_key}",
                        assigned_at,
                    ),
                ),
            )
            if assignment.ended:
                ended.append(row)
    if not ended:
        return
    ended_at = at + timedelta(minutes=15)
    with person_access_change_set(
        ctx.session,
        tenant.id,
        admin_id,
        ChangeSetRequest.seeded(
            ctx.seed, f"seed:{tenant.slug}:end-assignments", note=f"End {tenant.slug} leads"
        ),
    ):
        for row in ended:
            row.ended_at = ended_at
            row.updated_at = ended_at


def _seed_roadmap_save(  # noqa: PLR0913 - the saved roadmap, its tenant and lists
    ctx: _SeedContext,
    tenant: Tenant,
    save: RoadmapSave,
    saved: _SeededRoadmap,
    lists: _TenantListIds,
    *,
    at: datetime,
) -> None:
    """A member's save of the roadmap's status, its items' changes and its added items."""
    roadmap = saved.row
    with person_roadmap_change_set(
        ctx.session,
        tenant.id,
        ctx.named_people[save.persona_key].id,
        roadmap.id,
        ChangeSetRequest.seeded(ctx.seed, f"seed:{tenant.slug}:save:{save.slug}"),
        kind="save",
    ):
        roadmap.status_label_en = save.status_label.en
        roadmap.status_label_cy = save.status_label.cy
        roadmap.last_updated = save.last_updated
        roadmap.updated_at = at
        for update in save.updated_items:
            item = saved.items[update.key]
            item.phase_en, item.phase_cy = update.phase.en, update.phase.cy
            item.expected_outcome_en = update.expected_outcome.en
            item.expected_outcome_cy = update.expected_outcome.cy
            item.updated_at = at
        _seed_roadmap_items(ctx, tenant, saved, save.added_items, lists, at=at)


def _seed_roadmap_publication(
    ctx: _SeedContext,
    tenant: Tenant,
    spec: TenantRoadmapsSpec,
    published: _SeededRoadmap,
    *,
    at: datetime,
) -> None:
    """The tenant's admin publishes the roadmap's latest snapshot (`STY-140` S4, D6)."""
    roadmap = published.row
    with person_roadmap_change_set(
        ctx.session,
        tenant.id,
        ctx.named_people[spec.assigned_by].id,
        roadmap.id,
        ChangeSetRequest.seeded(ctx.seed, f"seed:{tenant.slug}:publish:{roadmap.slug}"),
        kind="publish",
    ) as change_set_id:
        published.publication = create_publication(
            ctx.session,
            PublicationInput(
                tenant_id=tenant.id,
                roadmap_id=roadmap.id,
                snapshot_id=latest_roadmap_snapshot_id(ctx.session, tenant.id, roadmap.id),
                published_by_change_set_id=change_set_id,
                published_at=at,
                publication_id=deterministic_uuidv7(
                    f"publication:{tenant.slug}:{roadmap.slug}", at
                ),
            ),
        )


def _seed_tenant_roadmaps(
    ctx: _SeedContext, tenant_slug: str, lists: _TenantListIds, *, minute_offset: int
) -> None:
    """Each roadmap and its items imported in a `'system'` change set, then members' changes.

    The tenant's admin assigns the leads before a Product Lead's save, then publishes
    each published roadmap, before an Admin's retirement, which ends its publication. All
    go through the person-scoped routines, so their change sets name the member (`STY-116`
    S3, `STY-127` S4, `STY-140` S4). Each publication is at or before the retirement.
    """
    tenant = ctx.tenants[tenant_slug]
    spec = TENANT_ROADMAPS[tenant_slug]
    created_at = ANCHOR_TIME + timedelta(hours=4, minutes=minute_offset)
    roadmaps: dict[str, _SeededRoadmap] = {}
    for index, roadmap in enumerate(spec.roadmaps):
        at = created_at + timedelta(seconds=index)
        roadmap_id = deterministic_uuidv7(f"roadmap:{tenant.slug}:{roadmap.slug}", at)
        with system_roadmap_change_set(
            ctx.session,
            tenant.id,
            roadmap_id,
            ChangeSetRequest.seeded(
                ctx.seed,
                f"seed:{tenant.slug}:roadmap:{roadmap.slug}",
                note=f"Seed {tenant.slug} roadmap {roadmap.slug}",
            ),
        ):
            row = create_roadmap(
                ctx.session, _roadmap_input(tenant, roadmap, lists, roadmap_id=roadmap_id, at=at)
            )
            seeded = roadmaps[roadmap.slug] = _SeededRoadmap(row=row)
            _seed_roadmap_items(ctx, tenant, seeded, roadmap.items, lists, at=at)

    _seed_roadmap_assignments(ctx, tenant, spec, roadmaps, at=created_at + timedelta(minutes=30))
    changed_at = created_at + timedelta(hours=1)
    for save in spec.saves:
        _seed_roadmap_save(ctx, tenant, save, roadmaps[save.slug], lists, at=changed_at)
    for roadmap in spec.roadmaps:
        if roadmap.published:
            _seed_roadmap_publication(ctx, tenant, spec, roadmaps[roadmap.slug], at=changed_at)

    retired = roadmaps[spec.retired_slug]
    with person_roadmap_change_set(
        ctx.session,
        tenant.id,
        ctx.named_people[spec.retired_by].id,
        retired.row.id,
        ChangeSetRequest.seeded(ctx.seed, f"seed:{tenant.slug}:retire:{spec.retired_slug}"),
        kind="retire",
    ) as change_set_id:
        retired.row.retired_at = changed_at
        retired.row.updated_at = changed_at
        # A retired roadmap is never left published (ADR-015 _Publication_).
        if retired.publication is not None:
            end_publication(
                ctx.session,
                retired.publication,
                ended_by_change_set_id=change_set_id,
                ended_at=changed_at,
            )


def _seed_platform_audit_log(ctx: _SeedContext) -> None:
    entries = [
        _AuditEntry(
            key=f"audit:tenant:{spec.slug}",
            action="tenant.created",
            target_type="tenant",
            target_id=ctx.tenants[spec.slug].id,
            reason=None,
            details={"slug": spec.slug},
            occurred_at=ctx.tenants[spec.slug].created_at,
        )
        for spec in TENANT_SPECS
    ]
    for persona_spec in NAMED_PERSONAS:
        person = ctx.named_people[persona_spec.key]
        if person.disabled_at is not None:
            entries.append(
                _AuditEntry(
                    key=f"audit:person:disabled:{persona_spec.key}",
                    action="person.disabled",
                    target_type="person",
                    target_id=person.id,
                    reason="Seeded disabled persona",
                    details={},
                    occurred_at=person.disabled_at,
                )
            )
    for entry in entries:
        ctx.session.add(
            PlatformAuditLog(
                id=deterministic_uuidv7(entry.key, entry.occurred_at),
                occurred_at=entry.occurred_at,
                action=entry.action,
                actor_kind="system",
                actor_person_id=None,
                actor_ref="seed",
                target_type=entry.target_type,
                target_id=entry.target_id,
                reason=entry.reason,
                details=entry.details,
            )
        )


def _format_persona_summary_roles(
    memberships: tuple[tuple[str, ShippedRoleKey], ...],
    ended_in_tenants: frozenset[str],
    *,
    disabled: bool,
) -> tuple[str, ...]:
    labels: list[str] = []
    for tenant_slug, role_key in memberships:
        suffix = " (ended)" if tenant_slug in ended_in_tenants else ""
        labels.append(f"{tenant_slug}:{role_key.value}{suffix}")
    if disabled:
        labels.append("disabled")
    return tuple(labels)


def seed_database(
    session: Session,
    *,
    seed: int = DEFAULT_SEED,
    now: datetime | None = None,
    access_only: bool = False,
) -> SeedResult:
    """Seeds every access, lists and roadmaps table through ORM models and real triggers.

    `access_only` leaves every tenant's lists and roadmaps empty, its lists at revision 0,
    for `roadmaps-import-sheets` to fill (STY-165 S5).
    """
    effective_now = datetime.now(UTC) if now is None else now.astimezone(UTC)

    tenants = _seed_tenants(session)
    named_people = _seed_named_personas(session)
    generated_members = _seed_generated_members(session, seed=seed)

    ctx = _SeedContext(
        session=session,
        seed=seed,
        now=effective_now,
        tenants=tenants,
        named_people=named_people,
        generated_members=generated_members,
    )

    dhcw_roles, dhcw_memberships = _seed_tenant_bootstrap(ctx, DHCW_SLUG, minute_offset=0)
    cwm_aur_roles, cwm_aur_memberships = _seed_tenant_bootstrap(ctx, CWM_AUR_SLUG, minute_offset=5)

    dhcw_invitations = _seed_dhcw_admin_actions(ctx, dhcw_roles, dhcw_memberships)
    cwm_aur_invitation = _seed_cwm_aur_admin_actions(ctx, cwm_aur_roles, cwm_aur_memberships)
    if not access_only:
        dhcw_lists = _seed_tenant_lists(ctx, DHCW_SLUG, minute_offset=0)
        cwm_aur_lists = _seed_tenant_lists(ctx, CWM_AUR_SLUG, minute_offset=5)
        _seed_tenant_roadmaps(ctx, DHCW_SLUG, dhcw_lists, minute_offset=0)
        _seed_tenant_roadmaps(ctx, CWM_AUR_SLUG, cwm_aur_lists, minute_offset=5)
    _seed_platform_audit_log(ctx)
    session.flush()

    return SeedResult(
        seed=seed,
        tenants=tuple(
            SeededTenant(
                id=tenants[spec.slug].id,
                slug=spec.slug,
                name_en=spec.name_en,
                name_cy=spec.name_cy,
            )
            for spec in TENANT_SPECS
        ),
        personas=tuple(
            SeededPerson(
                id=named_people[spec.key].id,
                key=spec.key,
                display_name=spec.display_name,
                email=spec.email,
                issuer=spec.issuer,
                subject=spec.subject,
                summary_roles=_format_persona_summary_roles(
                    spec.memberships, spec.ended_in_tenants, disabled=spec.disabled
                ),
            )
            for spec in NAMED_PERSONAS
        ),
        generated_member_count=len(generated_members),
        invitations=(*dhcw_invitations, cwm_aur_invitation),
    )


def run_seed(
    url: str,
    *,
    seed: int = DEFAULT_SEED,
    now: datetime | None = None,
    access_only: bool = False,
    environ: Mapping[str, str] | None = None,
) -> SeedResult:
    """Truncates and deterministically seeds the local database under all five safety guards."""
    validate_seed_environment(os.environ if environ is None else environ)
    engine = create_pinned_admin_engine(url)
    try:
        with (
            engine.connect() as connection,
            connection.begin(),
            Session(bind=connection, autoflush=False) as session,
        ):
            assert_superuser(connection)
            truncate_public_tables(connection)
            return seed_database(session, seed=seed, now=now, access_only=access_only)
    finally:
        engine.dispose()
