"""Deterministic seeder for tenants, people, access, lists, roadmaps and private scratches.

Runs every tenant in `TENANT_SPECS` through one generic pipeline over the real ORM models
and PostgreSQL triggers (`session_replication_role = 'origin'`), delegating roadmap event
replay and scratch validation to `tools.seed.roadmap_seeding`.
"""

import os
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Final, Literal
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
    active_tenant_roles,
)
from tools.seed.roadmap_seeding import SeedContext, TenantListIds, seed_tenant_roadmaps
from tools.seed.tenants import TENANT_ROADMAPS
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
    actor_kind: Literal["system", "platform_job"] = "system"
    actor_ref: str = "seed"


def _validate_tenant_registries() -> None:
    expected = {spec.slug for spec in TENANT_SPECS}
    for name, registry in (
        ("TENANT_PRIMARY_ADMIN", TENANT_PRIMARY_ADMIN),
        ("TENANT_INVITATIONS", TENANT_INVITATIONS),
        ("TENANT_LISTS", TENANT_LISTS),
        ("TENANT_ROADMAPS", TENANT_ROADMAPS),
    ):
        if set(registry) != expected:
            msg = f"{name} keys {sorted(registry)!r} do not match TENANT_SPECS {sorted(expected)!r}"
            raise ValueError(msg)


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
    # Personas joining via a redeemed invitation get their membership inside their own
    # redemption change set (`_seed_tenant_access_actions`), mirroring `0019`.
    redeemed_joiners = {
        template.redeemed_by
        for template in TENANT_INVITATIONS[tenant_slug]
        if template.status == "redeemed" and template.redeemed_by is not None
    }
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
            if spec.key in redeemed_joiners:
                continue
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


def _issue_tenant_invitations(
    ctx: SeedContext,
    tenant: Tenant,
    roles: dict[ShippedRoleKey, Role],
    templates: Sequence[InvitationTemplate],
    *,
    base_anchor: datetime,
) -> tuple[
    list[tuple[InvitationTemplate, Invitation]],
    list[SeededInvitation],
    list[tuple[str, InvitationTemplate, Invitation]],
]:
    """Issues invitations with each change set attributed to its actual inviter or job."""
    by_inviter: dict[str, list[InvitationTemplate]] = {}
    platform_templates: list[InvitationTemplate] = []
    for template in templates:
        if template.platform_execution_id is not None:
            platform_templates.append(template)
        else:
            if template.invited_by is None:
                msg = f"Person invitation {template.label!r} requires invited_by"
                raise ValueError(msg)
            by_inviter.setdefault(template.invited_by, []).append(template)

    created: list[tuple[InvitationTemplate, Invitation]] = []
    summaries: list[SeededInvitation] = []
    platform_issued: list[tuple[str, InvitationTemplate, Invitation]] = []

    for inviter_index, (inviter_key, group) in enumerate(by_inviter.items()):
        with person_access_change_set(
            ctx.session,
            tenant.id,
            ctx.people[inviter_key].id,
            ChangeSetRequest.seeded(
                ctx.seed,
                f"seed:{tenant.slug}:invitations:{inviter_key}",
                note=f"Seed {tenant.slug} invitations issued by {inviter_key}",
            ),
        ):
            batch, batch_summaries = _seed_invitation_batch(
                ctx,
                tenant,
                roles,
                group,
                anchor=base_anchor + timedelta(minutes=inviter_index * 5),
            )
            created.extend(batch)
            summaries.extend(batch_summaries)

    for job_index, template in enumerate(platform_templates):
        execution_id = template.platform_execution_id
        if execution_id is None:
            msg = f"Platform invitation {template.label!r} requires platform_execution_id"
            raise ValueError(msg)
        with system_access_change_set(
            ctx.session,
            tenant.id,
            ChangeSetRequest.seeded(
                ctx.seed,
                f"seed:{tenant.slug}:platform-invitation:{template.label}",
                note=f"Seed {tenant.slug} platform-job invitation {template.label}",
            ),
            actor_kind="platform_job",
            actor_ref=execution_id,
        ):
            batch, batch_summaries = _seed_invitation_batch(
                ctx,
                tenant,
                roles,
                (template,),
                anchor=base_anchor + timedelta(minutes=20 + job_index),
            )
            created.extend(batch)
            summaries.extend(batch_summaries)
            platform_issued.append((tenant.slug, template, batch[0][1]))

    return created, summaries, platform_issued


def _seed_tenant_access_actions(
    ctx: SeedContext,
    tenant_slug: str,
    roles: dict[ShippedRoleKey, Role],
    memberships: dict[str, Membership],
    *,
    minute_offset: int,
) -> tuple[list[SeededInvitation], list[tuple[str, InvitationTemplate, Invitation]]]:
    """Issues invitations, redeems accepted ones in the redeemer's change set, then revokes/ends."""
    tenant = ctx.tenants[tenant_slug]
    primary_admin = ctx.people[TENANT_PRIMARY_ADMIN[tenant_slug]]
    base_anchor = ANCHOR_TIME + timedelta(hours=2, minutes=minute_offset)

    created, seeded, platform_issued = _issue_tenant_invitations(
        ctx, tenant, roles, TENANT_INVITATIONS[tenant_slug], base_anchor=base_anchor
    )

    action_ts = base_anchor + timedelta(hours=2)
    for index, (template, invitation) in enumerate(created):
        if template.status != "redeemed":
            continue
        if template.redeemed_by is None:
            msg = f"Redeemed invitation {template.label!r} requires redeemed_by"
            raise ValueError(msg)
        redeemer = ctx.people[template.redeemed_by]
        redeem_ts = action_ts + timedelta(seconds=index)
        with person_access_change_set(
            ctx.session,
            tenant.id,
            redeemer.id,
            ChangeSetRequest.seeded(
                ctx.seed,
                f"seed:{tenant.slug}:redeem:{template.label}",
                note=f"Redeem invitation {template.label}",
            ),
        ):
            invitation.redeemed_at = redeem_ts
            invitation.updated_at = redeem_ts
            invitation.redeemed_by_person_id = redeemer.id
            memberships[template.redeemed_by] = create_membership(
                ctx.session,
                MembershipInput(
                    tenant_id=tenant.id,
                    person_id=redeemer.id,
                    role_id=roles[template.role_key].id,
                    created_at=redeem_ts,
                    membership_id=deterministic_uuidv7(
                        f"membership:{tenant.slug}:{template.redeemed_by}", redeem_ts
                    ),
                ),
            )

    revoked = [pair for pair in created if pair[0].status == "revoked"]
    ended_personas = [p for p in NAMED_PERSONAS if tenant_slug in p.ended_in_tenants]
    if revoked or ended_personas:
        follow_up_ts = action_ts + timedelta(minutes=10)
        with person_access_change_set(
            ctx.session,
            tenant.id,
            primary_admin.id,
            ChangeSetRequest.seeded(
                ctx.seed,
                f"seed:{tenant.slug}:access-follow-up",
                note=f"Revoke invitations and end sample memberships in {tenant.slug}",
            ),
        ):
            for _template, invitation in revoked:
                invitation.revoked_at = follow_up_ts
                invitation.updated_at = follow_up_ts
                invitation.revoked_by_kind = "person"
                invitation.revoked_by_person_id = primary_admin.id
            for persona in ended_personas:
                membership = memberships[persona.key]
                membership.ended_at = follow_up_ts
                membership.updated_at = follow_up_ts

    return seeded, platform_issued


def _seed_tenant_lists(
    ctx: SeedContext, tenant_slug: str, *, minute_offset: int
) -> tuple[TenantListIds, tuple[Family | Tag, ...]]:
    """Seeds the tenant's four lists active; returns entries to retire after roadmap seeding."""
    tenant = ctx.tenants[tenant_slug]
    spec = TENANT_LISTS[tenant_slug]
    created_at = ANCHOR_TIME + timedelta(hours=1, minutes=minute_offset)
    ids = TenantListIds(families={}, categories={}, organisations={}, tags={})
    to_retire: list[Family | Tag] = []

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
                to_retire.append(row)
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
            ids.organisations[organisation.key] = create_organisation(
                ctx.session,
                OrganisationInput(
                    tenant_id=tenant.id,
                    key=organisation.key,
                    abbreviation_en=organisation.abbreviation_en,
                    abbreviation_cy=organisation.abbreviation_cy,
                    short_name_en=organisation.short_name_en,
                    short_name_cy=organisation.short_name_cy,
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
                to_retire.append(tag_row)

    return ids, tuple(to_retire)


def _retire_tenant_lists(
    ctx: SeedContext,
    tenant_slug: str,
    entries: Sequence[Family | Tag],
    *,
    at: datetime,
) -> None:
    if not entries:
        return
    tenant = ctx.tenants[tenant_slug]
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
        for entry in entries:
            entry.retired_at = at
            entry.updated_at = at


def _seed_platform_audit_log(
    ctx: SeedContext,
    platform_invitations: Sequence[tuple[str, InvitationTemplate, Invitation]],
) -> None:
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
    for tenant_slug, template, invitation in platform_invitations:
        execution_id = template.platform_execution_id
        if execution_id is None:
            msg = f"Platform invitation {template.label!r} requires platform_execution_id"
            raise ValueError(msg)
        entries.append(
            _AuditEntry(
                key=f"audit:invitation:{template.label}",
                action="invitation.issued",
                target_type="invitation",
                target_id=invitation.id,
                reason="Seeded platform-job admin invitation",
                details={"tenant_slug": tenant_slug, "role": template.role_key.value},
                occurred_at=invitation.created_at,
                actor_kind="platform_job",
                actor_ref=execution_id,
            )
        )
    for entry in entries:
        ctx.session.add(
            PlatformAuditLog(
                id=deterministic_uuidv7(entry.key, entry.occurred_at),
                occurred_at=entry.occurred_at,
                action=entry.action,
                actor_kind=entry.actor_kind,
                actor_person_id=None,
                actor_ref=entry.actor_ref,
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
    _validate_tenant_registries()
    effective_now = datetime.now(UTC) if now is None else now.astimezone(UTC)
    tenants = _seed_tenants(session)
    people = _seed_people(session, seed=seed)
    ctx = SeedContext(
        session=session,
        seed=seed,
        now=effective_now,
        tenants=tenants,
        people=people,
        active_roles=active_tenant_roles(),
    )

    all_invitations: list[SeededInvitation] = []
    platform_invitations: list[tuple[str, InvitationTemplate, Invitation]] = []
    for index, tenant_spec in enumerate(TENANT_SPECS):
        offset = index * 5
        roles, memberships = _seed_tenant_bootstrap(ctx, tenant_spec.slug, minute_offset=offset)
        tenant_invitations, tenant_platform = _seed_tenant_access_actions(
            ctx, tenant_spec.slug, roles, memberships, minute_offset=offset
        )
        all_invitations.extend(tenant_invitations)
        platform_invitations.extend(tenant_platform)
        if not access_only:
            lists, to_retire = _seed_tenant_lists(ctx, tenant_spec.slug, minute_offset=offset)
            seed_tenant_roadmaps(ctx, tenant_spec.slug, lists, minute_offset=offset)
            _retire_tenant_lists(
                ctx,
                tenant_spec.slug,
                to_retire,
                at=ANCHOR_TIME + timedelta(days=2, minutes=offset),
            )

    _seed_platform_audit_log(ctx, platform_invitations)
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
