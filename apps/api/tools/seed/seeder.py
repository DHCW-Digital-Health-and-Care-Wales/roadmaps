"""Deterministic seeder for tenants, people, access, lists, roadmaps and private scratches.

Runs every tenant in `TENANT_SPECS` through one generic pipeline over the real ORM models
and PostgreSQL triggers (`session_replication_role = 'origin'`), delegating roadmap event
replay and scratch validation to `tools.seed.roadmap_seeding`.
"""

import os
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Final
from uuid import UUID

from sqlalchemy.orm import Session

from roadmaps_api.authz import ShippedRoleKey
from roadmaps_api.models import (
    Family,
    Invitation,
    Membership,
    Person,
    PlatformAuditLog,
    Role,
    Tag,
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
    MembershipInput,
    OrganisationInput,
    PersonInput,
    TagInput,
    create_category,
    create_family,
    create_invitation,
    create_membership,
    create_organisation,
    create_person_with_identity,
    create_shipped_roles,
    create_tag,
    create_tenant,
    person_access_change_set,
    person_lists_change_set,
    system_access_change_set,
    system_lists_change_set,
)
from tools.seed.guards import (
    assert_superuser,
    create_pinned_admin_engine,
    validate_seed_environment,
)
from tools.seed.lists import TENANT_LISTS
from tools.seed.personas import (
    GENERATED_MEMBER_SLOTS,
    LOCAL_MOCK_ISSUER,
    NAMED_PERSONAS,
    TENANT_INVITATIONS,
    TENANT_PRIMARY_ADMIN,
    TENANT_SPECS,
    InvitationStatus,
    InvitationTemplate,
)
from tools.seed.roadmap_seeding import SeedContext, TenantListIds, seed_tenant_roadmaps
from tools.seed.welsh import create_faker, example_email, welsh_name_parts

INVITATION_LIFETIME: Final = timedelta(days=7)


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
    status: InvitationStatus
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
class _AuditEntry:
    key: str
    action: str
    target_type: str
    target_id: UUID
    reason: str | None
    details: dict[str, str]
    occurred_at: datetime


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


def _seed_people(session: Session, *, seed: int) -> dict[str, Person]:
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

    faker = create_faker(seed)
    for index, slot in enumerate(GENERATED_MEMBER_SLOTS, start=1):
        created_at = ANCHOR_TIME + timedelta(minutes=45 + index)
        given, family = welsh_name_parts(faker)
        email = example_email(given, family, index=index, domain=slot.email_domain)
        subject = f"local-generated-{seed}-{slot.key}"
        person, _identity = create_person_with_identity(
            session,
            PersonInput(
                display_name=f"{given} {family}",
                email=email,
                subject=subject,
                issuer=LOCAL_MOCK_ISSUER,
                created_at=created_at,
                last_sign_in_at=created_at + timedelta(hours=2),
                person_id=deterministic_uuidv7(f"generated-person:{seed}:{slot.key}", created_at),
                identity_id=deterministic_uuidv7(
                    f"generated-identity:{seed}:{slot.key}", created_at
                ),
            ),
        )
        people[slot.key] = person
    return people


def _seed_tenant_bootstrap(
    ctx: SeedContext,
    tenant_slug: str,
    *,
    minute_offset: int,
) -> tuple[dict[ShippedRoleKey, Role], dict[str, Membership]]:
    tenant = ctx.tenants[tenant_slug]
    role_ts = ANCHOR_TIME + timedelta(minutes=70 + minute_offset)
    memberships_by_key: dict[str, Membership] = {}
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
                memberships_by_key[spec.key] = create_membership(
                    ctx.session,
                    MembershipInput(
                        tenant_id=tenant.id,
                        person_id=ctx.people[spec.key].id,
                        role_id=roles[role_key].id,
                        created_at=member_ts,
                        membership_id=deterministic_uuidv7(
                            f"membership:{tenant.slug}:{spec.key}", member_ts
                        ),
                    ),
                )
                if not spec.disabled and tenant.slug not in spec.ended_in_tenants:
                    ctx.active_roles[(tenant.slug, spec.key)] = role_key
        for index, slot in enumerate(GENERATED_MEMBER_SLOTS, start=1):
            for membership_tenant, role_key in slot.memberships:
                if membership_tenant != tenant.slug:
                    continue
                member_ts = role_ts + timedelta(minutes=1, seconds=index)
                create_membership(
                    ctx.session,
                    MembershipInput(
                        tenant_id=tenant.id,
                        person_id=ctx.people[slot.key].id,
                        role_id=roles[role_key].id,
                        created_at=member_ts,
                        membership_id=deterministic_uuidv7(
                            f"generated-membership:{ctx.seed}:{tenant.slug}:{slot.key}", member_ts
                        ),
                    ),
                )
                ctx.active_roles[(tenant.slug, slot.key)] = role_key
    return roles, memberships_by_key


def _seed_invitation_batch(
    ctx: SeedContext,
    tenant: Tenant,
    roles: dict[ShippedRoleKey, Role],
    templates: Sequence[InvitationTemplate],
    *,
    anchor: datetime,
) -> tuple[list[tuple[InvitationTemplate, Invitation]], list[SeededInvitation]]:
    created: list[tuple[InvitationTemplate, Invitation]] = []
    summaries: list[SeededInvitation] = []
    for index, template in enumerate(templates):
        entry_anchor = anchor + timedelta(minutes=index)
        raw_token = derive_invitation_token(ctx.seed, template.label)
        created_at = ctx.now if template.status == "pending" else entry_anchor
        inviter_id = None if template.invited_by is None else ctx.people[template.invited_by].id
        row = create_invitation(
            ctx.session,
            InvitationInput(
                tenant_id=tenant.id,
                email=template.email,
                role_id=roles[template.role_key].id,
                raw_token=raw_token,
                invited_by_person_id=inviter_id,
                issued_by_platform_execution_id=template.platform_execution_id,
                created_at=created_at,
                expires_at=created_at + INVITATION_LIFETIME,
                invitation_id=deterministic_uuidv7(f"invitation:{template.label}", entry_anchor),
            ),
        )
        created.append((template, row))
        summaries.append(
            SeededInvitation(
                id=row.id,
                tenant_slug=tenant.slug,
                email=row.email,
                role_key=template.role_key,
                status=template.status,
                raw_token=raw_token,
                expires_at=row.expires_at,
            )
        )
    return created, summaries


def _apply_invitation_follow_up(
    ctx: SeedContext,
    tenant_slug: str,
    template: InvitationTemplate,
    invitation: Invitation,
    *,
    action_ts: datetime,
) -> None:
    if template.status == "revoked":
        revoker_key = template.revoked_by or TENANT_PRIMARY_ADMIN[tenant_slug]
        invitation.revoked_at = action_ts
        invitation.updated_at = action_ts
        invitation.revoked_by_kind = "person"
        invitation.revoked_by_person_id = ctx.people[revoker_key].id
    elif template.status == "redeemed":
        if template.redeemed_by is None:
            msg = f"Redeemed invitation {template.label!r} requires redeemed_by"
            raise ValueError(msg)
        invitation.redeemed_at = action_ts
        invitation.updated_at = action_ts
        invitation.redeemed_by_person_id = ctx.people[template.redeemed_by].id


def _seed_tenant_access_actions(
    ctx: SeedContext,
    tenant_slug: str,
    roles: dict[ShippedRoleKey, Role],
    memberships: dict[str, Membership],
    *,
    minute_offset: int,
) -> list[SeededInvitation]:
    """Issues invitations (person- and platform-job-scoped), then revokes, redeems & ends."""
    tenant = ctx.tenants[tenant_slug]
    primary_admin = ctx.people[TENANT_PRIMARY_ADMIN[tenant_slug]]
    templates = TENANT_INVITATIONS.get(tenant_slug, ())
    base_anchor = ANCHOR_TIME + timedelta(hours=2, minutes=minute_offset)

    person_templates = [t for t in templates if t.platform_execution_id is None]
    platform_templates = [t for t in templates if t.platform_execution_id is not None]
    created: list[tuple[InvitationTemplate, Invitation]] = []
    seeded: list[SeededInvitation] = []

    if person_templates:
        with person_access_change_set(
            ctx.session,
            tenant.id,
            primary_admin.id,
            ChangeSetRequest.seeded(
                ctx.seed,
                f"seed:{tenant.slug}:invitations",
                note=f"Seed {tenant.slug} sample invitations",
            ),
        ):
            batch, summaries = _seed_invitation_batch(
                ctx, tenant, roles, person_templates, anchor=base_anchor
            )
            created.extend(batch)
            seeded.extend(summaries)

    if platform_templates:
        with system_access_change_set(
            ctx.session,
            tenant.id,
            ChangeSetRequest.seeded(
                ctx.seed,
                f"seed:{tenant.slug}:platform-invitations",
                note=f"Seed {tenant.slug} platform-job invitations",
            ),
        ):
            batch, summaries = _seed_invitation_batch(
                ctx,
                tenant,
                roles,
                platform_templates,
                anchor=base_anchor + timedelta(minutes=20),
            )
            created.extend(batch)
            seeded.extend(summaries)

    ended_personas = [p for p in NAMED_PERSONAS if tenant_slug in p.ended_in_tenants]
    follow_ups = [pair for pair in created if pair[0].status in {"revoked", "redeemed"}]
    if follow_ups or ended_personas:
        action_ts = base_anchor + timedelta(hours=2)
        with person_access_change_set(
            ctx.session,
            tenant.id,
            primary_admin.id,
            ChangeSetRequest.seeded(
                ctx.seed,
                f"seed:{tenant.slug}:access-follow-up",
                note=f"Revoke/redeem invitations and end sample memberships in {tenant.slug}",
            ),
        ):
            for template, invitation in follow_ups:
                _apply_invitation_follow_up(
                    ctx, tenant_slug, template, invitation, action_ts=action_ts
                )
            for persona in ended_personas:
                membership = memberships[persona.key]
                membership.ended_at = action_ts
                membership.updated_at = action_ts

    return seeded


def _seed_tenant_lists(ctx: SeedContext, tenant_slug: str, *, minute_offset: int) -> TenantListIds:
    """Seeds the tenant's four lists active, then retires any marked `retired` by its admin."""
    tenant = ctx.tenants[tenant_slug]
    spec = TENANT_LISTS[tenant_slug]
    created_at = ANCHOR_TIME + timedelta(hours=1, minutes=minute_offset)
    ids = TenantListIds(families={}, categories={}, organisations={}, tags={})
    retired_families: list[Family] = []
    retired_tags: list[Tag] = []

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
            row = create_family(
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
            )
            ids.families[family.name_en] = row.id
            if family.retired:
                retired_families.append(row)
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
            tag_row = create_tag(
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
            )
            ids.tags[tag.name_en] = tag_row.id
            if tag.retired:
                retired_tags.append(tag_row)

    if retired_families or retired_tags:
        retired_at = created_at + timedelta(minutes=30)
        admin = ctx.people[TENANT_PRIMARY_ADMIN[tenant_slug]]
        with person_lists_change_set(
            ctx.session,
            tenant.id,
            admin.id,
            ChangeSetRequest.seeded(
                ctx.seed,
                f"seed:{tenant.slug}:retire-lists",
                note=f"Retire legacy list entries in {tenant.slug}",
            ),
        ):
            for entry in (*retired_families, *retired_tags):
                entry.retired_at = retired_at
                entry.updated_at = retired_at
    return ids


def _seed_platform_audit_log(ctx: SeedContext) -> None:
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
        person = ctx.people[persona_spec.key]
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
    """Seeds every access, lists, roadmaps and scratches table through ORM models and triggers.

    `access_only` leaves every tenant's lists, roadmaps and scratches empty, with lists at
    revision 0, for `roadmaps-import-sheets` to fill (`STY-165` S5).
    """
    effective_now = datetime.now(UTC) if now is None else now.astimezone(UTC)
    tenants = _seed_tenants(session)
    people = _seed_people(session, seed=seed)
    ctx = SeedContext(
        session=session,
        seed=seed,
        now=effective_now,
        tenants=tenants,
        people=people,
    )

    all_invitations: list[SeededInvitation] = []
    for index, tenant_spec in enumerate(TENANT_SPECS):
        offset = index * 5
        roles, memberships = _seed_tenant_bootstrap(ctx, tenant_spec.slug, minute_offset=offset)
        all_invitations.extend(
            _seed_tenant_access_actions(
                ctx, tenant_spec.slug, roles, memberships, minute_offset=offset
            )
        )
        if not access_only:
            lists = _seed_tenant_lists(ctx, tenant_spec.slug, minute_offset=offset)
            seed_tenant_roadmaps(ctx, tenant_spec.slug, lists, minute_offset=offset)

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
                id=people[spec.key].id,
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
        generated_member_count=len(GENERATED_MEMBER_SLOTS),
        invitations=tuple(all_invitations),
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
