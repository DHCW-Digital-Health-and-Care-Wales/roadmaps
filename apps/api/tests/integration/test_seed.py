"""Integration tests for STY-093 deterministic seeder against real PostgreSQL 18.

Covers S1 (truncate + ORM seeding through real access open/sign-off triggers),
S2 (determinism across runs and `--seed` variation), S3 (hash-only token storage,
zero raw tokens in DB or structured logs, CLI stdout summary), S4 (non-superuser
refusal before mutation, direct env/Cloud Run guard enforcement and `PGHOSTADDR`
pinning on the ORM engine), and S5 (reusable factories and real `roadmaps_app` RLS); and
STY-115 S4 (each tenant's bilingual families and categories in a signed-off lists change
set, identical across runs), with STY-130 S4 (its NHS Wales organisations and tags);
STY-116 S3 (each tenant's bilingual roadmaps, each in change sets of its own, imported
by the seed and saved or retired by a member); and
STY-127 S4 (a snapshot of every lists and roadmap change set, and each tenant's roadmap
assignments, one ended, written by its admin before any save); and
STY-136 (item factories, each tenant's bilingual items imported with their roadmaps and
changed by a save, identical across runs and isolated by tenant); and
STY-140 S4 (each published roadmap published by its tenant's admin, its publication ended
when the roadmap is retired, identical across runs).
"""

import json
import os
import re
import subprocess
import sys
from collections import defaultdict
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import UUID

import psycopg
import pytest
from psycopg import sql
from sqlalchemy import and_, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import SHIPPED_ROLES, Permission, ShippedRoleKey
from roadmaps_api.database import PERSON_SETTING, TENANT_SETTING, session_info
from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS
from roadmaps_api.migrations import latest_revision
from roadmaps_api.models import (
    AuthSession,
    Base,
    Category,
    ChangeSet,
    ChangeSetSignoff,
    ChangeSummary,
    Family,
    Identity,
    Invitation,
    ItemOrganisation,
    ItemTag,
    Membership,
    Organisation,
    Person,
    PlatformAuditLog,
    Publication,
    Roadmap,
    RoadmapAssignment,
    RoadmapItem,
    Role,
    RolePermission,
    SignInTransaction,
    Snapshot,
    Tag,
    Tenant,
    TenantScope,
)
from roadmaps_api.settings import ENV, SettingsError
from tests import harness
from tests.support import Lines
from tools.local_db import ADMIN_DATABASE_URL, truncate_public_tables
from tools.seed import (
    CWM_AUR_SLUG,
    DEFAULT_SEED,
    DHCW_SLUG,
    LOCAL_MOCK_ISSUER,
    NAMED_PERSONAS,
    NHS_WALES_ORGANISATIONS,
    TENANT_LISTS,
    TENANT_ROADMAPS,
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
    RoadmapInput,
    RoadmapItemInput,
    RoadmapItemSpec,
    RoleInput,
    SessionInput,
    SignInTransactionInput,
    TagInput,
    TenantSpec,
    create_category,
    create_family,
    create_identity,
    create_invitation,
    create_item_organisation,
    create_item_tag,
    create_membership,
    create_organisation,
    create_person_with_identity,
    create_roadmap,
    create_roadmap_item,
    create_role,
    create_session,
    create_shipped_roles,
    create_sign_in_transaction,
    create_tag,
    create_tenant,
    derive_invitation_token,
    hash_invitation_token,
    person_access_change_set,
    run_seed,
    system_access_change_set,
    system_lists_change_set,
    system_roadmap_change_set,
)

API_DIR = Path(__file__).parent.parent.parent
BUILT_IN_ORGANISATIONS = (
    API_DIR.parent / "editor/src/infrastructure/google-sheets/built-in-organisations.ts"
)
BUILT_IN_ORGANISATION = re.compile(
    r'code: "(?P<code>[^"]+)",\s*shortName: "(?P<short_name>[^"]+)",'
    r'\s*name: \{\s*en: "(?P<name_en>[^"]+)",\s*cy: "(?P<name_cy>[^"]+)",?\s*\},'
    r"\s*national: (?P<national>true|false),"
)
FIXED_NOW = datetime(2026, 11, 27, 12, 0, 0, tzinfo=UTC)
SEED_ENV = {ENV: "test"}

ORM_MODELS: tuple[type[Base], ...] = (
    Tenant,
    TenantScope,
    Person,
    Identity,
    Role,
    RolePermission,
    Membership,
    Invitation,
    PlatformAuditLog,
    Family,
    Category,
    Organisation,
    Tag,
    Roadmap,
    RoadmapAssignment,
    RoadmapItem,
    ItemTag,
    ItemOrganisation,
)
ALL_SEEDED_MODELS = (
    *ORM_MODELS,
    ChangeSet,
    ChangeSummary,
    ChangeSetSignoff,
    Snapshot,
    Publication,
)
PENDING_TOKEN_PATTERN = re.compile(r"<\s*([^>\s]+)\s*>\s+token=([A-Za-z0-9_-]+)")


@dataclass(frozen=True)
class _ChangeSetRow:
    domain_columns: tuple[Any, ...]
    is_signed_off: bool


@dataclass(frozen=True)
class _DatabaseSnapshot:
    orm_rows: dict[type[Base], list[tuple[Any, ...]]]
    change_sets: list[_ChangeSetRow]
    summaries: list[tuple[Any, ...]]
    snapshots: list[tuple[Any, ...]]
    publications: list[tuple[Any, ...]]


def _snapshot_database(connection: psycopg.Connection) -> _DatabaseSnapshot:
    """Every seeded row as stored, in raw SQL: `SELECT *` compares each column, mapped or not."""
    orm_rows: dict[type[Base], list[tuple[Any, ...]]] = {}
    for model in ORM_MODELS:
        if model is TenantScope:
            # Opening a change set sets updated_at = now() on its scope's row, and seeding
            # opens both scopes: compare the deterministic columns only.
            orm_rows[model] = connection.execute(
                "SELECT tenant_id, scope, revision FROM public.tenant_scopes"
                " ORDER BY tenant_id, scope"
            ).fetchall()
            continue
        orm_rows[model] = connection.execute(
            sql.SQL("SELECT * FROM public.{} ORDER BY id").format(
                sql.Identifier(model.__tablename__)
            )
        ).fetchall()

    raw_change_sets = connection.execute(
        "SELECT cs.tenant_id, cs.scope, cs.scope_id, cs.kind, cs.actor_kind,"
        " cs.actor_person_id, cs.actor_ref, cs.base_revision, cs.revision,"
        " cs.idempotency_key, cs.request_hash, cs.note, cs.batch_ref,"
        " (s.change_set_id IS NOT NULL) AS is_signed_off"
        " FROM public.change_sets AS cs"
        " LEFT JOIN public.change_set_signoffs AS s"
        "   ON s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id"
        " ORDER BY cs.tenant_id, cs.scope, cs.scope_id NULLS FIRST, cs.revision"
    ).fetchall()
    change_sets = [
        _ChangeSetRow(domain_columns=row[:-1], is_signed_off=bool(row[-1]))
        for row in raw_change_sets
    ]

    # A publication's summary names its snapshot and change sets by the database's ids,
    # which `publications` below compares by their revisions instead.
    summaries = connection.execute(
        "SELECT cs.tenant_id, cs.scope, cs.scope_id, cs.revision, sm.entity_type,"
        " sm.entity_id, sm.action, sm.field,"
        " CASE WHEN sm.entity_type <> 'publication' THEN sm.old_value"
        "   WHEN sm.field IS NULL THEN sm.old_value - %(ids)s::text[]"
        "   WHEN sm.field = ANY(%(ids)s::text[]) THEN NULL ELSE sm.old_value END,"
        " CASE WHEN sm.entity_type <> 'publication' THEN sm.new_value"
        "   WHEN sm.field IS NULL THEN sm.new_value - %(ids)s::text[]"
        "   WHEN sm.field = ANY(%(ids)s::text[]) THEN NULL ELSE sm.new_value END"
        " FROM public.change_summaries AS sm"
        " JOIN public.change_sets AS cs"
        "   ON cs.tenant_id = sm.tenant_id AND cs.id = sm.change_set_id"
        " ORDER BY cs.tenant_id, cs.scope, cs.scope_id NULLS FIRST, cs.revision,"
        "   sm.entity_type, sm.entity_id, sm.action, coalesce(sm.field, '')",
        {"ids": ["snapshot_id", "published_by_change_set_id", "ended_by_change_set_id"]},
    ).fetchall()

    # A snapshot's change set by its scope and revision, since its id is the database's.
    snapshots = connection.execute(
        "SELECT cs.tenant_id, cs.scope, cs.scope_id, cs.revision, sn.tenant_id, sn.scope,"
        " sn.scope_id, sn.schema_version, sn.lists_revision, sn.content"
        " FROM public.snapshots AS sn"
        " JOIN public.change_sets AS cs"
        "   ON cs.tenant_id = sn.tenant_id AND cs.id = sn.change_set_id"
        " ORDER BY cs.tenant_id, cs.scope, cs.scope_id NULLS FIRST, cs.revision"
    ).fetchall()
    # A publication's change sets and snapshot by their revisions, as above.
    publications = connection.execute(
        "SELECT p.id, p.tenant_id, p.roadmap_id, p.published_at, p.ended_at,"
        " published_by.revision, ended_by.revision, pinned.revision"
        " FROM public.publications AS p"
        " JOIN public.change_sets AS published_by"
        "   ON published_by.tenant_id = p.tenant_id"
        "   AND published_by.id = p.published_by_change_set_id"
        " LEFT JOIN public.change_sets AS ended_by"
        "   ON ended_by.tenant_id = p.tenant_id AND ended_by.id = p.ended_by_change_set_id"
        " JOIN public.snapshots AS sn ON sn.tenant_id = p.tenant_id AND sn.id = p.snapshot_id"
        " JOIN public.change_sets AS pinned"
        "   ON pinned.tenant_id = sn.tenant_id AND pinned.id = sn.change_set_id"
        " ORDER BY p.id"
    ).fetchall()
    return _DatabaseSnapshot(
        orm_rows=orm_rows,
        change_sets=change_sets,
        summaries=summaries,
        snapshots=snapshots,
        publications=publications,
    )


@pytest.mark.usefixtures("database_url")
def test_seed_truncates_manual_edits_populates_all_tables_via_real_triggers_and_preserves_alembic(
    worker_database: str,
    worker_admin: psycopg.Connection,
) -> None:
    with worker_admin.transaction():
        worker_admin.execute(
            "INSERT INTO public.tenants (slug, name_en) VALUES ('manual-edit', 'Manual Edit')"
        )

    result = run_seed(harness.admin_url(worker_database), now=FIXED_NOW, environ=SEED_ENV)

    # Raw SQL: Alembic's version table has no model.
    version_row = worker_admin.execute("SELECT version_num FROM public.alembic_version").fetchone()
    assert version_row == (latest_revision().name,)

    for model in ALL_SEEDED_MODELS:
        assert harness.count_rows(worker_database, model) > 0, f"no rows in {model.__tablename__}"
    # D14: pnpm api:seed leaves sign_in_transactions and sessions empty.
    for empty_model in (AuthSession, SignInTransaction):
        assert harness.count_rows(worker_database, empty_model) == 0, empty_model.__tablename__
    assert harness.count_rows(worker_database, Membership, Membership.ended_at.is_not(None)) == 1
    assert (
        harness.count_rows(
            worker_database, RoadmapAssignment, RoadmapAssignment.ended_at.is_not(None)
        )
        == 1
    )
    assert harness.count_rows(worker_database, Person, Person.disabled_at.is_not(None)) == 1

    with harness.admin_session(worker_database) as session:
        assert set(session.scalars(select(Tenant.slug))) == {DHCW_SLUG, CWM_AUR_SLUG}
        for seeded_tenant in result.tenants:
            scopes = set(
                session.scalars(
                    select(TenantScope.scope).where(TenantScope.tenant_id == seeded_tenant.id)
                )
            )
            assert scopes == {"access", "lists"}

            role_ids = dict(
                session.execute(
                    select(Role.system_key, Role.id).where(Role.tenant_id == seeded_tenant.id)
                ).all()
            )
            assert set(role_ids) == {key.value for key in ShippedRoleKey}
            for key in ShippedRoleKey:
                perms = set(
                    session.scalars(
                        select(RolePermission.permission).where(
                            RolePermission.tenant_id == seeded_tenant.id,
                            RolePermission.role_id == role_ids[key.value],
                        )
                    )
                )
                assert perms == {perm.value for perm in SHIPPED_ROLES[key]}

        identities = session.execute(select(Identity.issuer, Identity.email)).all()
        assert len(identities) == len(NAMED_PERSONAS) + result.generated_member_count
        assert all(issuer == LOCAL_MOCK_ISSUER for issuer, _email in identities)
        assert all(email.endswith(".example") for _issuer, email in identities)

        invitations = list(session.scalars(select(Invitation)))
        assert all(
            inv.email.endswith(".example") and inv.provider == "local_mock" for inv in invitations
        )
        pending = [i for i in invitations if i.revoked_at is None and i.expires_at > FIXED_NOW]
        revoked = [i for i in invitations if i.revoked_at is not None]
        expired = [i for i in invitations if i.revoked_at is None and i.expires_at < FIXED_NOW]
        assert len(pending) >= 1
        assert all(
            i.created_at == FIXED_NOW and i.expires_at == FIXED_NOW + timedelta(days=7)
            for i in pending
        )
        assert len(revoked) >= 1
        assert all(i.revoked_by_kind == "person" for i in revoked)
        assert len(expired) >= 1

        actors = set(
            session.execute(
                select(ChangeSet.actor_kind, ChangeSet.actor_person_id, ChangeSet.actor_ref)
            )
        )
        assert ("system", None, "seed") in actors
        primary_admin = next(p for p in result.personas if p.key == "dhcw_admin_primary")
        assert ("person", primary_admin.id, None) in actors

        summary_triples = set(
            session.execute(
                select(ChangeSummary.entity_type, ChangeSummary.action, ChangeSummary.field)
            )
        )
        assert {
            ("role", "added", None),
            ("role_permission", "added", None),
            ("membership", "added", None),
            ("invitation", "added", None),
            ("invitation", "changed", "revoked_at"),
            ("membership", "changed", "ended_at"),
            ("roadmap_assignment", "added", None),
            ("roadmap_assignment", "changed", "ended_at"),
        } <= summary_triples

        audit_actions = set(
            session.execute(
                select(
                    PlatformAuditLog.action, PlatformAuditLog.actor_kind, PlatformAuditLog.actor_ref
                )
            )
        )
        assert {
            ("tenant.created", "system", "seed"),
            ("person.disabled", "system", "seed"),
        } <= audit_actions

        # Historical timestamps are chronologically consistent with referenced rows.
        out_of_order_memberships = session.scalars(
            select(func.count())
            .select_from(Membership)
            .join(Role, and_(Role.tenant_id == Membership.tenant_id, Role.id == Membership.role_id))
            .where(Membership.created_at < Role.created_at)
        ).one()
        assert out_of_order_memberships == 0
        out_of_order_invitations = session.scalars(
            select(func.count())
            .select_from(Invitation)
            .join(Tenant, Tenant.id == Invitation.tenant_id)
            .where(Invitation.created_at < Tenant.created_at)
        ).one()
        assert out_of_order_invitations == 0
        mismatched_disable_audit = session.scalars(
            select(func.count())
            .select_from(PlatformAuditLog)
            .join(Person, Person.id == PlatformAuditLog.target_id)
            .where(
                PlatformAuditLog.action == "person.disabled",
                PlatformAuditLog.occurred_at != Person.disabled_at,
            )
        ).one()
        assert mismatched_disable_audit == 0


@pytest.mark.usefixtures("database_url")
def test_seed_writes_each_tenant_s_bilingual_lists_in_one_signed_off_lists_change_set(
    worker_database: str,
) -> None:
    result = run_seed(harness.admin_url(worker_database), now=FIXED_NOW, environ=SEED_ENV)

    with harness.admin_session(worker_database) as session:
        for tenant in result.tenants:
            spec = TENANT_LISTS[tenant.slug]
            families = session.execute(
                select(Family.name_en, Family.name_cy, Family.colour, Family.retired_at).where(
                    Family.tenant_id == tenant.id
                )
            ).all()
            assert sorted(families) == sorted(
                (f.name_en, f.name_cy, f.colour, None) for f in spec.families
            )
            assert len({colour for _en, _cy, colour, _retired in families}) == len(families)
            categories = session.execute(
                select(Category.name_en, Category.name_cy).where(Category.tenant_id == tenant.id)
            ).all()
            assert sorted(categories) == sorted((c.name_en, c.name_cy) for c in spec.categories)
            organisations = session.execute(
                select(
                    Organisation.code,
                    Organisation.short_name,
                    Organisation.name_en,
                    Organisation.name_cy,
                    Organisation.national,
                    Organisation.retired_at,
                ).where(Organisation.tenant_id == tenant.id)
            ).all()
            assert sorted(organisations) == sorted(
                (o.code, o.short_name, o.name_en, o.name_cy, o.national, None)
                for o in NHS_WALES_ORGANISATIONS
            )
            tags = session.execute(
                select(Tag.name_en, Tag.name_cy, Tag.retired_at).where(Tag.tenant_id == tenant.id)
            ).all()
            assert sorted(tags) == sorted((t.name_en, t.name_cy, None) for t in spec.tags)
            # The default seed retires no list entry (D4).
            for model in (Family, Category, Organisation, Tag):
                retired = model.retired_at.is_not(None)
                assert harness.count_rows(worker_database, model, retired) == 0

            lists_change_set = session.scalars(
                select(ChangeSet).where(
                    ChangeSet.tenant_id == tenant.id, ChangeSet.scope == "lists"
                )
            ).one()
            assert (
                lists_change_set.kind,
                lists_change_set.actor_kind,
                lists_change_set.actor_person_id,
                lists_change_set.actor_ref,
                lists_change_set.revision,
            ) == ("list_change", "system", None, "seed", 1)
            assert session.get(ChangeSetSignoff, (tenant.id, lists_change_set.id)) is not None
            assert session.get_one(TenantScope, (tenant.id, "lists")).revision == 1
            summaries = session.execute(
                select(ChangeSummary.entity_type, ChangeSummary.action).where(
                    ChangeSummary.change_set_id == lists_change_set.id
                )
            ).all()
            assert sorted(summaries) == sorted(
                [("family", "added")] * len(spec.families)
                + [("category", "added")] * len(spec.categories)
                + [("organisation", "added")] * len(spec.organisations)
                + [("tag", "added")] * len(spec.tags)
            )
            snapshot = session.scalars(
                select(Snapshot).where(Snapshot.change_set_id == lists_change_set.id)
            ).one()
            assert snapshot.schema_version == 2
            assert {key: len(entries) for key, entries in snapshot.content.items()} == {
                "families": len(spec.families),
                "categories": len(spec.categories),
                "organisations": len(spec.organisations),
                "tags": len(spec.tags),
            }

    assert {slug: len(spec.families) for slug, spec in TENANT_LISTS.items()} == {
        DHCW_SLUG: 3,
        CWM_AUR_SLUG: 2,
    }
    assert {slug: len(spec.categories) for slug, spec in TENANT_LISTS.items()} == {
        DHCW_SLUG: 6,
        CWM_AUR_SLUG: 6,
    }
    # The editor's 14 built-in organisations, in its order, All Wales alone national (D4).
    assert all(spec.organisations == NHS_WALES_ORGANISATIONS for spec in TENANT_LISTS.values())
    built_in = [
        (m["code"], m["short_name"], m["name_en"], m["name_cy"], m["national"] == "true")
        for m in BUILT_IN_ORGANISATION.finditer(BUILT_IN_ORGANISATIONS.read_text(encoding="utf-8"))
    ]
    assert [
        (o.code, o.short_name, o.name_en, o.name_cy, o.national) for o in NHS_WALES_ORGANISATIONS
    ] == built_in
    assert len(built_in) == 14
    assert [o.code for o in NHS_WALES_ORGANISATIONS if o.national] == ["National"]
    assert {slug: len(spec.tags) for slug, spec in TENANT_LISTS.items()} == {
        DHCW_SLUG: 5,
        CWM_AUR_SLUG: 5,
    }


@pytest.mark.usefixtures("database_url")
def test_seed_writes_each_tenant_s_bilingual_roadmaps_through_roadmap_change_sets(
    worker_database: str,
) -> None:
    result = run_seed(harness.admin_url(worker_database), now=FIXED_NOW, environ=SEED_ENV)
    persona = {p.key: p.id for p in result.personas}

    with harness.admin_session(worker_database) as session:
        slugs: dict[str, set[str]] = {}
        for tenant in result.tenants:
            roadmaps = session.scalars(
                select(Roadmap).where(Roadmap.tenant_id == tenant.id).order_by(Roadmap.slug)
            ).all()
            active = [r for r in roadmaps if r.retired_at is None]
            slugs[tenant.slug] = {r.slug for r in roadmaps}
            retired = [r for r in roadmaps if r.retired_at is not None]
            assert len(retired) == 1, tenant.slug
            # A tenant's roadmaps sit in its own families and categories.
            assert {r.family_id for r in roadmaps if r.family_id} <= set(
                session.scalars(select(Family.id).where(Family.tenant_id == tenant.id))
            )
            assert {r.category_id for r in roadmaps if r.category_id} <= set(
                session.scalars(select(Category.id).where(Category.tenant_id == tenant.id))
            )

            change_sets = session.scalars(
                select(ChangeSet)
                .where(ChangeSet.tenant_id == tenant.id, ChangeSet.scope == "roadmap")
                .order_by(ChangeSet.scope_id, ChangeSet.revision)
            ).all()
            assert all(
                session.get(ChangeSetSignoff, (tenant.id, cs.id)) is not None for cs in change_sets
            )
            # Every roadmap was imported by the seed at revision 1...
            imports = {cs.scope_id for cs in change_sets if cs.revision == 1}
            assert imports == {r.id for r in roadmaps}
            assert {
                (cs.kind, cs.actor_kind, cs.actor_person_id, cs.actor_ref)
                for cs in change_sets
                if cs.revision == 1
            } == {("import", "system", None, "seed")}
            # ...then saved or retired by a member, the row at its last change set's revision.
            later = [
                (cs.scope_id, cs.kind, cs.actor_kind, cs.actor_person_id)
                for cs in change_sets
                if cs.revision > 1
            ]
            assert ("retire", "person") in {(kind, actor) for _id, kind, actor, _p in later}
            assert retired[0].id in {rid for rid, kind, _a, _p in later if kind == "retire"}
            last_revision = {cs.scope_id: cs.revision for cs in change_sets}
            assert {r.id: r.revision for r in roadmaps} == last_revision
            summaries = session.execute(
                select(ChangeSummary.entity_type, ChangeSummary.action)
                .join(ChangeSet, ChangeSet.id == ChangeSummary.change_set_id)
                .where(ChangeSet.tenant_id == tenant.id, ChangeSet.scope == "roadmap")
            ).all()
            assert summaries.count(("roadmap", "added")) == len(roadmaps)
            assert {entity for entity, _action in summaries} == {
                "roadmap",
                "roadmap_item",
                "item_tag",
                "item_organisation",
                "publication",
            }

            if tenant.slug == DHCW_SLUG:
                assert len(active) in {5, 6}
                published = set(
                    session.scalars(
                        select(Publication.roadmap_id).where(Publication.ended_at.is_(None))
                    )
                )
                assert {r.id in published for r in active} == {True, False}
                assert None in {r.family_id for r in active}
                assert len({r.family_id for r in active if r.family_id}) == 3
                assert None in {r.title_cy for r in active}
                assert any(r.title_cy for r in active)
                for column in (
                    "category_id",
                    "status_label_en",
                    "product_lead",
                    "last_updated",
                    "vision_en",
                    "service_description_en",
                ):
                    assert {getattr(r, column) is None for r in active} == {True, False}, column
                assert (
                    "save",
                    "person",
                    persona["dhcw_product_lead"],
                ) in {(kind, actor, person) for _id, kind, actor, person in later}
                assert any(
                    kind == "retire" and person == persona["dhcw_admin_primary"]
                    for _id, kind, _actor, person in later
                )
            else:
                assert len(active) in {2, 3}
                assert any(
                    kind == "retire" and person == persona["cwm_aur_admin"]
                    for _id, kind, _actor, person in later
                )
    assert not slugs[DHCW_SLUG] & slugs[CWM_AUR_SLUG]


@pytest.mark.usefixtures("database_url")
def test_seed_publishes_each_published_roadmap_and_ends_the_retired_one_s_publication(
    worker_database: str,
) -> None:
    result = run_seed(harness.admin_url(worker_database), now=FIXED_NOW, environ=SEED_ENV)
    persona = {p.key: p.id for p in result.personas}

    with harness.admin_session(worker_database) as session:
        for tenant in result.tenants:
            spec = TENANT_ROADMAPS[tenant.slug]
            ids = {
                r.slug: r.id
                for r in session.scalars(select(Roadmap).where(Roadmap.tenant_id == tenant.id))
            }
            rows = session.execute(
                select(Publication, ChangeSet)
                .join(ChangeSet, ChangeSet.id == Publication.published_by_change_set_id)
                .where(Publication.tenant_id == tenant.id)
            ).all()
            by_roadmap = {publication.roadmap_id: (publication, cs) for publication, cs in rows}
            # One publication per published roadmap, published by the tenant's admin.
            assert len(rows) == len(by_roadmap)
            assert set(by_roadmap) == {ids[r.slug] for r in spec.roadmaps if r.published}
            assert {
                (cs.kind, cs.actor_kind, cs.actor_person_id) for _p, cs in by_roadmap.values()
            } == {("publish", "person", persona[spec.assigned_by])}
            for publication, cs in by_roadmap.values():
                # It pins the latest snapshot, and its own change set stores none.
                pinned = session.get_one(Snapshot, publication.snapshot_id)
                pinned_by = session.get_one(ChangeSet, pinned.change_set_id)
                assert (pinned.scope_id, pinned_by.revision) == (
                    publication.roadmap_id,
                    cs.revision - 1,
                )
                assert (
                    session.scalars(
                        select(Snapshot.id).where(Snapshot.change_set_id == cs.id)
                    ).one_or_none()
                    is None
                )
            # The retired roadmap's publication, if it had one, ended in its retirement.
            retired_id = ids[spec.retired_slug]
            for roadmap_id, (publication, _cs) in by_roadmap.items():
                if roadmap_id != retired_id:
                    assert publication.ended_at is None
                    continue
                ended_by = session.get_one(ChangeSet, publication.ended_by_change_set_id)
                assert ended_by.kind == "retire"
                assert publication.ended_at is not None
                assert publication.published_at <= publication.ended_at
            if tenant.slug == DHCW_SLUG:
                assert spec.retired_slug == "welsh-patient-administration"
                assert retired_id in by_roadmap


@pytest.mark.usefixtures("database_url")
def test_seed_snapshots_every_lists_and_roadmap_change_set_and_assigns_leads_before_saves(
    worker_database: str,
) -> None:
    result = run_seed(harness.admin_url(worker_database), now=FIXED_NOW, environ=SEED_ENV)
    persona_keys = {p.id: p.key for p in result.personas}
    tenant_slugs = {t.id: t.slug for t in result.tenants}

    with harness.admin_session(worker_database) as session:
        # One snapshot per lists and roadmap change set, of its scope; none for access, nor
        # for a publish, which pins one (STY-140 S2).
        snapshotted = session.execute(
            select(ChangeSet.scope, ChangeSet.scope_id, Snapshot.scope, Snapshot.scope_id)
            .outerjoin(
                Snapshot,
                and_(
                    Snapshot.tenant_id == ChangeSet.tenant_id,
                    Snapshot.change_set_id == ChangeSet.id,
                ),
            )
            .where(ChangeSet.scope != "access", ChangeSet.kind != "publish")
        ).all()
        assert snapshotted
        assert all(
            (scope, scope_id) == (snapshot_scope, snapshot_scope_id)
            for scope, scope_id, snapshot_scope, snapshot_scope_id in snapshotted
        )
        assert harness.count_rows(worker_database, Snapshot) == len(snapshotted)
        assert {t.id for t in result.tenants} == set(session.scalars(select(Snapshot.tenant_id)))

        assignments = session.execute(
            select(
                RoadmapAssignment.tenant_id,
                Roadmap.slug,
                RoadmapAssignment.person_id,
                RoadmapAssignment.ended_at.is_not(None),
                RoadmapAssignment.id,
                Roadmap.id,
            )
            .join(
                Roadmap,
                and_(
                    Roadmap.tenant_id == RoadmapAssignment.tenant_id,
                    Roadmap.id == RoadmapAssignment.roadmap_id,
                ),
            )
            .execution_options(include_ended=True)
        ).all()
        assert {
            (tenant_slugs[tenant_id], slug, persona_keys[person_id], ended)
            for tenant_id, slug, person_id, ended, _assignment, _roadmap in assignments
        } == {
            (DHCW_SLUG, "choose-pharmacy", "dhcw_product_lead", False),
            (DHCW_SLUG, "nhs-wales-app", "dhcw_product_lead", False),
            (DHCW_SLUG, "nhs-wales-app", "multi_tenant_member", False),
            (DHCW_SLUG, "laboratory-information-network", "multi_tenant_member", True),
            (CWM_AUR_SLUG, "district-nursing", "cwm_aur_product_lead", False),
        }
        # Lowri is assigned to the roadmap before she saves it (ADR-019): the seeder writes
        # on one connection, whose `uuidv7()` ids rise in the order the change sets open.
        [(assignment_id, roadmap_id)] = [
            (assignment, roadmap)
            for _tenant, slug, person_id, _ended, assignment, roadmap in assignments
            if (slug, persona_keys[person_id]) == ("choose-pharmacy", "dhcw_product_lead")
        ]
        assigned_in = session.scalars(
            select(ChangeSummary.change_set_id).where(
                ChangeSummary.entity_id == assignment_id, ChangeSummary.action == "added"
            )
        ).one()
        saved_in = session.scalars(
            select(ChangeSet.id).where(
                ChangeSet.scope == "roadmap",
                ChangeSet.scope_id == roadmap_id,
                ChangeSet.kind == "save",
            )
        ).one()
        assert assigned_in < saved_in

        # Written by each tenant's admin in person-scoped access change sets.
        assignment_change_sets = session.execute(
            select(ChangeSet.tenant_id, ChangeSet.actor_person_id, ChangeSet.actor_kind)
            .join(ChangeSummary, ChangeSummary.change_set_id == ChangeSet.id)
            .where(ChangeSummary.entity_type == "roadmap_assignment")
            .distinct()
        ).all()
        assert {actor_kind for _tenant, _person, actor_kind in assignment_change_sets} == {"person"}
        assert {
            (tenant_slugs[tenant_id], persona_keys.get(person_id))
            for tenant_id, person_id, _actor_kind in assignment_change_sets
        } == {(DHCW_SLUG, "dhcw_admin_primary"), (CWM_AUR_SLUG, "cwm_aur_admin")}


def _detail_levels(details: str) -> list[int]:
    """Each line's level in a canonical outline: its count of leading hyphens."""
    return [len(line) - len(line.lstrip("-")) for line in details.split("\n")]


@dataclass(frozen=True)
class _SeededItems:
    """The seeded items by tenant and roadmap slug, in page order, and their links."""

    by_roadmap: dict[tuple[str, str], list[RoadmapItem]]
    # Each item's links in id order, the order the seed wrote them, with the tenant slug
    # of the list entry each names.
    tags: dict[UUID, list[tuple[str, str | None, str]]]
    organisations: dict[UUID, list[tuple[str, bool, str]]]


def _read_seeded_items(worker_database: str, tenant_slugs: dict[UUID, str]) -> _SeededItems:
    with harness.admin_session(worker_database) as session:
        roadmaps = {
            roadmap.id: (tenant_slugs[roadmap.tenant_id], roadmap.slug)
            for roadmap in session.scalars(select(Roadmap))
        }
        by_roadmap: dict[tuple[str, str], list[RoadmapItem]] = defaultdict(list)
        for item in session.scalars(
            select(RoadmapItem).order_by(RoadmapItem.placement, RoadmapItem.position)
        ):
            by_roadmap[roadmaps[item.roadmap_id]].append(item)
        # Joined by the entry's id alone, so a link to another tenant's entry would show.
        tags: dict[UUID, list[tuple[str, str | None, str]]] = defaultdict(list)
        for item_id, name_en, name_cy, tenant_id in session.execute(
            select(ItemTag.item_id, Tag.name_en, Tag.name_cy, Tag.tenant_id)
            .join(Tag, Tag.id == ItemTag.tag_id)
            .order_by(ItemTag.id)
        ):
            tags[item_id].append((name_en, name_cy, tenant_slugs[tenant_id]))
        organisations: dict[UUID, list[tuple[str, bool, str]]] = defaultdict(list)
        for item_id, code, national, tenant_id in session.execute(
            select(
                ItemOrganisation.item_id,
                Organisation.code,
                Organisation.national,
                Organisation.tenant_id,
            )
            .join(Organisation, Organisation.id == ItemOrganisation.organisation_id)
            .order_by(ItemOrganisation.id)
        ):
            organisations[item_id].append((code, national, tenant_slugs[tenant_id]))
    return _SeededItems(by_roadmap=by_roadmap, tags=tags, organisations=organisations)


def _item_spec(tenant_slug: str, roadmap_slug: str, title_en: str) -> RoadmapItemSpec:
    """The spec an item was seeded from, imported with its roadmap or added by a save."""
    tenant_spec = TENANT_ROADMAPS[tenant_slug]
    [spec] = [
        item
        for slug, items in (
            *((roadmap.slug, roadmap.items) for roadmap in tenant_spec.roadmaps),
            *((save.slug, save.added_items) for save in tenant_spec.saves),
        )
        if slug == roadmap_slug
        for item in items
        if item.title.en == title_en
    ]
    return spec


@pytest.mark.usefixtures("database_url")
def test_seed_places_each_roadmap_s_items_and_links_them_as_their_specs_say(
    worker_database: str,
) -> None:
    result = run_seed(harness.admin_url(worker_database), now=FIXED_NOW, environ=SEED_ENV)
    seeded = _read_seeded_items(worker_database, {t.id: t.slug for t in result.tenants})

    # Every roadmap of `STY-136` S2 holds its items; every other stays empty.
    assert {key: len(rows) for key, rows in seeded.by_roadmap.items()} == {
        (DHCW_SLUG, "nhs-wales-app"): 8,
        (DHCW_SLUG, "welsh-nursing-care-record"): 2,
        (DHCW_SLUG, "choose-pharmacy"): 2,
        (DHCW_SLUG, "welsh-patient-administration"): 1,
        (CWM_AUR_SLUG, "district-nursing"): 3,
    }
    for (tenant_slug, roadmap_slug), rows in seeded.by_roadmap.items():
        positions: dict[str, list[int]] = defaultdict(list)
        for row in rows:
            positions[row.placement].append(row.position)
        assert all(p == list(range(1, len(p) + 1)) for p in positions.values()), (
            tenant_slug,
            roadmap_slug,
        )
        for row in rows:
            # Its links, in the order written, to its own tenant's bilingual entries.
            spec = _item_spec(tenant_slug, roadmap_slug, row.title_en)
            tags = seeded.tags[row.id]
            organisations = seeded.organisations[row.id]
            assert [name_en for name_en, _cy, _tenant in tags] == list(spec.tags), row.title_en
            assert [code for code, _national, _tenant in organisations] == list(spec.organisations)
            assert all(name_cy for _en, name_cy, _tenant in tags)
            assert {tenant for *_, tenant in (*tags, *organisations)} <= {tenant_slug}
    nursing = seeded.by_roadmap[CWM_AUR_SLUG, "district-nursing"]
    assert all(row.title_cy for row in nursing)
    assert any(seeded.tags[row.id] for row in nursing)
    assert all(seeded.organisations[row.id] for row in nursing)


@pytest.mark.usefixtures("database_url")
def test_seed_s_nhs_wales_app_items_cover_placements_outlines_and_links(
    worker_database: str,
) -> None:
    result = run_seed(harness.admin_url(worker_database), now=FIXED_NOW, environ=SEED_ENV)
    seeded = _read_seeded_items(worker_database, {t.id: t.slug for t in result.tenants})
    app = seeded.by_roadmap[DHCW_SLUG, "nhs-wales-app"]
    tags = {row.id: [name_en for name_en, _cy, _tenant in seeded.tags[row.id]] for row in app}
    organisations = {row.id: seeded.organisations[row.id] for row in app}

    assert {row.placement for row in app} == set(ROADMAP_ITEM_PLACEMENTS)
    assert [row.position for row in app if row.placement == "now"] == [1, 2]
    # Details at levels 0 to 2, in Welsh of the English outline's shape, of another shape,
    # and in English alone.
    outlines = [
        (_detail_levels(row.details_en), row.details_cy and _detail_levels(row.details_cy))
        for row in app
        if row.details_en
    ]
    assert {level for en, _cy in outlines for level in en} == {0, 1, 2}
    assert any(en == cy for en, cy in outlines)
    assert any(cy and len(en) != len(cy) for en, cy in outlines)
    assert any(cy is None for _en, cy in outlines)
    # A minimal item beside rich ones, and a description longer than a card's three lines.
    assert any(
        row.title_cy is None
        and (row.description_en, row.expected_outcome_en, row.phase_en, row.details_en)
        == (None, None, None, None)
        and not tags[row.id]
        and not organisations[row.id]
        for row in app
    )
    assert any(row.description_en and len(row.description_en) > 300 for row in app)
    # Several tags on an item, written out of alphabetical order.
    assert any(len(names) > 1 and names != sorted(names) for names in tags.values())
    codes = {(code, national) for links in organisations.values() for code, national, _ in links}
    assert ("National", True) in codes
    assert {"CAVUHB", "SBUHB", "BCUHB"} <= {code for code, _national in codes}


@pytest.mark.usefixtures("database_url")
def test_seed_snapshots_choose_pharmacy_s_items_before_and_after_its_save(
    worker_database: str,
) -> None:
    result = run_seed(harness.admin_url(worker_database), now=FIXED_NOW, environ=SEED_ENV)
    dhcw = next(t for t in result.tenants if t.slug == DHCW_SLUG)

    with harness.admin_session(worker_database) as session:
        roadmap = session.scalars(
            select(Roadmap).where(Roadmap.tenant_id == dhcw.id, Roadmap.slug == "choose-pharmacy")
        ).one()
        snapshots = session.execute(
            select(ChangeSet.revision, ChangeSet.kind, Snapshot.schema_version, Snapshot.content)
            .join(
                Snapshot,
                and_(
                    Snapshot.tenant_id == ChangeSet.tenant_id,
                    Snapshot.change_set_id == ChangeSet.id,
                ),
            )
            .where(ChangeSet.scope == "roadmap", ChangeSet.scope_id == roadmap.id)
            .order_by(ChangeSet.revision)
        ).all()
        items = {
            item.title_en: item
            for item in session.scalars(
                select(RoadmapItem).where(RoadmapItem.roadmap_id == roadmap.id)
            )
        }
        tag_ids = dict(
            session.execute(select(Tag.name_en, Tag.id).where(Tag.tenant_id == dhcw.id)).all()
        )
        organisation_ids = dict(
            session.execute(
                select(Organisation.code, Organisation.id).where(Organisation.tenant_id == dhcw.id)
            ).all()
        )

    assert [(revision, kind, version) for revision, kind, version, _ in snapshots] == [
        (1, "import", 2),
        (2, "save", 2),
    ]
    imported, saved = (content["items"] for *_, content in snapshots)
    ailments = items["Common ailments service"]
    contraception = items["Contraception in community pharmacies"]

    def held(item: dict[str, Any]) -> tuple[Any, ...]:
        return (
            item["id"],
            item["placement"],
            item["position"],
            item["phase_en"],
            item["phase_cy"],
            item["expected_outcome_en"],
            item["tag_ids"],
            item["organisation_ids"],
        )

    # Revision 1 holds the imported item as imported...
    assert [held(item) for item in imported] == [
        (
            str(ailments.id),
            "now",
            1,
            "Beta",
            "Beta",
            "Treat minor illnesses at a pharmacy without a GP appointment.",
            [],
            [str(organisation_ids["National"])],
        )
    ]
    # ...and revision 2 the save's change to it and the item it added, as the rows now are.
    assert [held(item) for item in saved] == [
        (
            str(ailments.id),
            "now",
            1,
            "Live",
            "Byw",
            ailments.expected_outcome_en,
            [],
            [str(organisation_ids["National"])],
        ),
        (
            str(contraception.id),
            "now",
            2,
            None,
            None,
            None,
            [str(tag_ids["Data sharing"])],
            [str(organisation_ids["ABUHB"])],
        ),
    ]
    assert ailments.expected_outcome_en != imported[0]["expected_outcome_en"]
    assert ailments.updated_at > ailments.created_at


@pytest.mark.usefixtures("database_url")
def test_repeated_runs_are_deterministic_and_alternate_seed_varies_generated_data(
    worker_database: str,
    worker_admin: psycopg.Connection,
) -> None:
    admin_url = harness.admin_url(worker_database)

    first_result = run_seed(admin_url, seed=DEFAULT_SEED, now=FIXED_NOW, environ=SEED_ENV)
    first_snapshot = _snapshot_database(worker_admin)

    second_result = run_seed(admin_url, seed=DEFAULT_SEED, now=FIXED_NOW, environ=SEED_ENV)
    second_snapshot = _snapshot_database(worker_admin)

    assert first_result == second_result
    for model in ORM_MODELS:
        assert first_snapshot.orm_rows[model] == second_snapshot.orm_rows[model], (
            model.__tablename__
        )
    assert first_snapshot.change_sets == second_snapshot.change_sets
    assert first_snapshot.summaries == second_snapshot.summaries
    assert first_snapshot.snapshots == second_snapshot.snapshots
    assert first_snapshot.publications == second_snapshot.publications
    assert all(row.is_signed_off for row in first_snapshot.change_sets)

    # Different --seed varies Faker members and invitation tokens while keeping fixed contracts.
    other_result = run_seed(admin_url, seed=DEFAULT_SEED + 7, now=FIXED_NOW, environ=SEED_ENV)
    other_snapshot = _snapshot_database(worker_admin)

    assert other_result.tenants == first_result.tenants
    assert other_result.personas == first_result.personas
    for model in (RoadmapItem, ItemTag, ItemOrganisation):
        assert other_snapshot.orm_rows[model] == first_snapshot.orm_rows[model], model.__tablename__
    assert [inv.raw_token for inv in other_result.invitations] != [
        inv.raw_token for inv in first_result.invitations
    ]
    named_ids = {p.id for p in first_result.personas}
    first_generated_people = [
        row for row in first_snapshot.orm_rows[Person] if row[0] not in named_ids
    ]
    other_generated_people = [
        row for row in other_snapshot.orm_rows[Person] if row[0] not in named_ids
    ]
    assert first_generated_people != other_generated_people

    # Default clock (now=None) creates unexpired pending invitations with a 7-day lifetime.
    live_result = run_seed(admin_url, seed=DEFAULT_SEED, environ=SEED_ENV)
    live_now = datetime.now(UTC)
    pending_invs = [inv for inv in live_result.invitations if inv.status == "pending"]
    assert pending_invs
    assert all(inv.expires_at > live_now for inv in pending_invs)


@pytest.mark.usefixtures("database_url")
def test_invitations_store_only_sha256_hashes_and_cli_prints_summary_without_logging_tokens(
    worker_database: str,
    worker_admin: psycopg.Connection,
) -> None:
    completed = subprocess.run(
        [sys.executable, "-m", "tools.seed"],
        cwd=API_DIR,
        env={
            **os.environ,
            ENV: "test",
            ADMIN_DATABASE_URL: harness.admin_url(worker_database),
        },
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )
    assert completed.returncode == 0, completed.stderr
    assert completed.stderr == ""

    stdout_lines = completed.stdout.splitlines()
    log_line = json.loads(stdout_lines[0])
    assert log_line["logger"] == "roadmaps_api.seed"
    assert log_line["message"] == "seed.done"
    summary_text = "\n".join(stdout_lines[1:])

    # Inspect the rows the CLI subprocess itself wrote without reseeding.
    pending_from_stdout = dict(PENDING_TOKEN_PATTERN.findall(summary_text))
    assert set(pending_from_stdout) == {
        "invite.pending@dhcw.example",
        "invite.pending@cwm-aur.example",
    }
    revoked_token = derive_invitation_token(DEFAULT_SEED, "dhcw:revoked")
    expired_token = derive_invitation_token(DEFAULT_SEED, "dhcw:expired")
    expected_tokens = {
        **pending_from_stdout,
        "invite.revoked@dhcw.example": revoked_token,
        "invite.expired@dhcw.example": expired_token,
    }
    assert revoked_token not in summary_text
    assert expired_token not in summary_text

    with harness.admin_session(worker_database) as session:
        stored_hashes = dict(session.execute(select(Invitation.email, Invitation.token_hash)).all())
    assert set(stored_hashes) == set(expected_tokens)
    for email, raw_token in expected_tokens.items():
        assert stored_hashes[email] == hash_invitation_token(raw_token)
        assert raw_token not in json.dumps(log_line)

    # Raw SQL: `row_to_json` scans every stored column as text, mapped or not.
    for model in ALL_SEEDED_MODELS:
        rows_text = "\n".join(
            row_text
            for (row_text,) in worker_admin.execute(
                sql.SQL("SELECT row_to_json(t)::text FROM public.{} AS t").format(
                    sql.Identifier(model.__tablename__)
                )
            ).fetchall()
        )
        for raw_token in expected_tokens.values():
            assert raw_token not in rows_text, f"raw token found in {model.__tablename__}"

    for persona in NAMED_PERSONAS:
        assert persona.email in summary_text
        assert persona.subject in summary_text


def test_non_superuser_refusal_leaves_data_untouched_and_pghostaddr_is_pinned(
    database_url: str,
    worker_database: str,
    worker_admin: psycopg.Connection,
    lines: Lines,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with worker_admin.transaction():
        worker_admin.execute(
            "INSERT INTO public.tenants (slug, name_en) VALUES ('keep-me', 'Keep Me')"
        )

    with pytest.raises(SettingsError) as raised:
        run_seed(database_url, now=FIXED_NOW, environ=SEED_ENV)
    assert raised.value.invalid == [ADMIN_DATABASE_URL]
    [log_line] = lines.read()
    assert log_line["invalid_settings"] == [ADMIN_DATABASE_URL]
    assert harness.count_rows(worker_database, Tenant, Tenant.slug == "keep-me") == 1

    # S4 #5 proof: even with PGHOSTADDR set to unroutable TEST-NET-1, full seed targets loopback.
    monkeypatch.setenv("PGHOSTADDR", "192.0.2.1")
    monkeypatch.setenv("PGCONNECT_TIMEOUT", "2")
    result = run_seed(harness.admin_url(worker_database), now=FIXED_NOW, environ=SEED_ENV)
    assert {t.slug for t in result.tenants} == {DHCW_SLUG, CWM_AUR_SLUG}


@pytest.mark.usefixtures("database_url")
def test_run_seed_enforces_env_and_cloud_run_guards_directly(
    worker_database: str,
    worker_admin: psycopg.Connection,
    lines: Lines,
) -> None:
    with worker_admin.transaction():
        worker_admin.execute(
            "INSERT INTO public.tenants (slug, name_en) VALUES ('keep-direct', 'Keep Direct')"
        )
    with pytest.raises(SettingsError) as raised:
        run_seed(
            harness.admin_url(worker_database),
            now=FIXED_NOW,
            environ={ENV: "local", "K_SERVICE": "roadmaps-api"},
        )
    assert raised.value.invalid == ["K_SERVICE"]
    [log_line] = lines.read()
    assert log_line["invalid_settings"] == ["K_SERVICE"]
    assert harness.count_rows(worker_database, Tenant, Tenant.slug == "keep-direct") == 1


def _bootstrap_factory_tenant(
    admin_session: Session,
    *,
    slug: str,
) -> tuple[Tenant, Person, dict[ShippedRoleKey, Role]]:
    tenant = create_tenant(
        admin_session,
        TenantSpec(slug=slug, name_en=f"{slug} Tenant", name_cy=f"Tenant {slug}"),
        created_at=FIXED_NOW,
    )
    person, _identity = create_person_with_identity(
        admin_session,
        PersonInput(
            display_name="Carys Morgan",
            email=f"carys.morgan@{slug}.example",
            subject=f"local-{slug}-carys",
            created_at=FIXED_NOW,
        ),
    )
    with system_access_change_set(
        admin_session,
        tenant.id,
        ChangeSetRequest.seeded(DEFAULT_SEED, f"{slug}:bootstrap"),
    ):
        roles = create_shipped_roles(admin_session, tenant_id=tenant.id, created_at=FIXED_NOW)
    return tenant, person, roles


@pytest.mark.usefixtures("database_url")
def test_person_access_change_set_preserves_db_errors_and_restores_settings(
    worker_database: str,
) -> None:
    with harness.admin_session(worker_database) as admin_session:
        tenant, person, roles = _bootstrap_factory_tenant(admin_session, slug="err-tenant")
        admin_session.commit()

        # Prior transaction settings are restored after a normal exit.
        admin_session.execute(
            text("SELECT set_config(:setting, :value, true)"),
            {"setting": TENANT_SETTING, "value": "prior-tenant"},
        )
        admin_session.execute(
            text("SELECT set_config(:setting, :value, true)"),
            {"setting": PERSON_SETTING, "value": "prior-person"},
        )
        with person_access_change_set(
            admin_session,
            tenant.id,
            person.id,
            ChangeSetRequest.seeded(DEFAULT_SEED, "ok:normal-exit"),
        ):
            pass
        assert (
            admin_session.execute(
                text("SELECT current_setting(:setting, true)"), {"setting": TENANT_SETTING}
            ).scalar(),
            admin_session.execute(
                text("SELECT current_setting(:setting, true)"), {"setting": PERSON_SETTING}
            ).scalar(),
        ) == ("prior-tenant", "prior-person")
        admin_session.rollback()

        # Prior transaction settings are restored after a non-DB error inside the block.
        admin_session.execute(
            text("SELECT set_config(:setting, :value, true)"),
            {"setting": TENANT_SETTING, "value": "prior-tenant"},
        )
        msg = "boom"
        with (
            pytest.raises(ValueError, match="boom"),
            person_access_change_set(
                admin_session,
                tenant.id,
                person.id,
                ChangeSetRequest.seeded(DEFAULT_SEED, "err:python-error"),
            ),
        ):
            raise ValueError(msg)
        tenant_setting = admin_session.execute(
            text("SELECT current_setting(:setting, true)"), {"setting": TENANT_SETTING}
        ).scalar()
        person_setting = admin_session.execute(
            text("SELECT current_setting(:setting, true)"), {"setting": PERSON_SETTING}
        ).scalar()
        assert (tenant_setting, person_setting) == ("prior-tenant", "")
        admin_session.rollback()

        # A DB constraint violation inside the block propagates as IntegrityError (not masked).
        with (
            pytest.raises(IntegrityError),
            person_access_change_set(
                admin_session,
                tenant.id,
                person.id,
                ChangeSetRequest.seeded(DEFAULT_SEED, "err:bad-inv"),
            ),
        ):
            create_invitation(
                admin_session,
                InvitationInput(
                    tenant_id=tenant.id,
                    email="bad@err.example",
                    role_id=roles[ShippedRoleKey.VIEWER].id,
                    raw_token="bad-expiry-token",  # noqa: S106 - synthetic test token
                    invited_by_person_id=person.id,
                    created_at=FIXED_NOW,
                    expires_at=FIXED_NOW + timedelta(days=30),
                ),
            )
        admin_session.rollback()


def test_truncate_public_tables_on_empty_database_is_a_noop() -> None:
    empty_db = harness.unique_name("seed_empty")
    harness.create_database(empty_db)
    try:
        with harness.admin_connection(empty_db) as connection, connection.begin():
            truncate_public_tables(connection)
    finally:
        harness.drop_database(empty_db)


@pytest.mark.usefixtures("database_url")
def test_seed_factories_are_reusable_directly(
    worker_database: str,
    sessions: sessionmaker[Session],
) -> None:
    with harness.admin_session(worker_database) as admin_session:
        tenant, person, roles = _bootstrap_factory_tenant(admin_session, slug="factory-tenant")
        with system_access_change_set(
            admin_session,
            tenant.id,
            ChangeSetRequest.seeded(DEFAULT_SEED, "factory:membership"),
        ):
            create_membership(
                admin_session,
                MembershipInput(
                    tenant_id=tenant.id,
                    person_id=person.id,
                    role_id=roles[ShippedRoleKey.ADMIN].id,
                    created_at=FIXED_NOW,
                ),
            )
        with person_access_change_set(
            admin_session,
            tenant.id,
            person.id,
            ChangeSetRequest.seeded(DEFAULT_SEED, "factory:invite"),
        ):
            invitation = create_invitation(
                admin_session,
                InvitationInput(
                    tenant_id=tenant.id,
                    email="guest@factory.example",
                    role_id=roles[ShippedRoleKey.VIEWER].id,
                    raw_token="factory-raw-token",  # noqa: S106 - test fixture token
                    invited_by_person_id=person.id,
                    created_at=FIXED_NOW,
                    expires_at=FIXED_NOW + timedelta(days=7),
                ),
            )
            assert invitation.id is not None
        identity = admin_session.scalars(
            select(Identity).where(Identity.person_id == person.id)
        ).one()
        explicit_session_id = UUID("01960000-0000-7000-8000-000000000101")
        explicit_tx_id = UUID("01960000-0000-7000-8000-000000000102")
        auth_session = create_session(
            admin_session,
            SessionInput(
                person_id=person.id,
                identity_id=identity.id,
                raw_token="factory-session-token",  # noqa: S106 - test fixture token
                signed_in_at=FIXED_NOW,
                session_id=explicit_session_id,
            ),
        )
        assert auth_session.id == explicit_session_id
        tx = create_sign_in_transaction(
            admin_session,
            SignInTransactionInput(
                raw_state="factory-state",
                raw_cookie_token="factory-cookie-token",  # noqa: S106 - test fixture token
                nonce="factory-nonce",
                code_verifier="factory-verifier",
                created_at=FIXED_NOW,
                expires_at=FIXED_NOW + timedelta(minutes=10),
                transaction_id=explicit_tx_id,
            ),
        )
        assert tx.id == explicit_tx_id
        tenant_id = tenant.id
        person_id = person.id
        admin_session.commit()

    with sessions(info=session_info(tenant_id=tenant_id, person_id=person_id)) as session:
        assert list(session.scalars(select(Tenant.slug))) == ["factory-tenant"]
        assert len(list(session.scalars(select(Role.id)))) == 3
        assert len(list(session.scalars(select(Invitation.id)))) == 1


@pytest.mark.usefixtures("database_url")
def test_factories_make_custom_roles_ended_memberships_extra_identities_and_invitation_states(
    worker_database: str,
) -> None:
    with harness.admin_session(worker_database) as admin_session:
        tenant, person, roles = _bootstrap_factory_tenant(admin_session, slug="state-tenant")
        google = create_identity(
            admin_session,
            IdentityInput(
                person_id=person.id,
                issuer="https://accounts.google.com",
                subject="google-carys",
                email="carys.morgan@state-tenant.example",
                created_at=FIXED_NOW,
            ),
        )
        ended_at = FIXED_NOW + timedelta(days=1)
        with system_access_change_set(
            admin_session,
            tenant.id,
            ChangeSetRequest.seeded(DEFAULT_SEED, "factory:states"),
        ):
            custom = create_role(
                admin_session,
                RoleInput(
                    tenant_id=tenant.id,
                    name="Tagger",
                    created_at=FIXED_NOW,
                    permissions=frozenset({Permission.TAGS_EDIT}),
                ),
            )
            ended = create_membership(
                admin_session,
                MembershipInput(
                    tenant_id=tenant.id,
                    person_id=person.id,
                    role_id=custom.id,
                    created_at=FIXED_NOW,
                    ended_at=ended_at,
                ),
            )
            pending = InvitationInput(
                tenant_id=tenant.id,
                email="pending@state-tenant.example",
                role_id=roles[ShippedRoleKey.VIEWER].id,
                raw_token="token-pending",  # noqa: S106 - test fixture token
                provider="google",
                invited_by_person_id=person.id,
                created_at=FIXED_NOW,
                expires_at=FIXED_NOW + timedelta(days=7),
            )
            platform_issued = create_invitation(
                admin_session,
                replace(
                    pending,
                    email="platform@state-tenant.example",
                    raw_token="token-platform",  # noqa: S106 - test fixture token
                    invited_by_person_id=None,
                    issued_by_platform_execution_id="exec-1",
                ),
            )
            revoked = create_invitation(
                admin_session,
                replace(
                    pending,
                    email="revoked@state-tenant.example",
                    raw_token="token-revoked",  # noqa: S106 - test fixture token
                    revoked_at=ended_at,
                    revoked_by_person_id=person.id,
                ),
            )
            redeemed = create_invitation(
                admin_session,
                replace(
                    pending,
                    email="redeemed@state-tenant.example",
                    raw_token="token-redeemed",  # noqa: S106 - test fixture token
                    redeemed_at=ended_at,
                    redeemed_by_person_id=person.id,
                ),
            )
        admin_session.commit()

        assert (google.person_id, google.issuer) == (person.id, "https://accounts.google.com")
        custom_permissions = admin_session.scalars(
            select(RolePermission.permission).where(RolePermission.role_id == custom.id)
        ).all()
        assert (custom.system_key, custom_permissions) == (None, ["tags:edit"])
        assert (ended.ended_at, ended.updated_at) == (ended_at, ended_at)
        assert (
            platform_issued.provider,
            platform_issued.invited_by_kind,
            platform_issued.invited_by_person_id,
        ) == ("google", "platform_job", None)
        assert (revoked.revoked_by_kind, revoked.revoked_by_person_id) == ("person", person.id)
        assert (redeemed.redeemed_at, redeemed.redeemed_by_person_id) == (ended_at, person.id)

        with system_lists_change_set(
            admin_session,
            tenant.id,
            ChangeSetRequest.seeded(DEFAULT_SEED, "factory:lists"),
        ):
            retired_family = create_family(
                admin_session,
                FamilyInput(
                    tenant_id=tenant.id,
                    name_en="Retired Family",
                    colour="#0a0b0c",
                    created_at=FIXED_NOW,
                    retired_at=ended_at,
                ),
            )
            explicit_category_id = UUID("01960000-0000-7000-8000-000000000115")
            category = create_category(
                admin_session,
                CategoryInput(
                    tenant_id=tenant.id,
                    name_en="Uncategorised",
                    created_at=FIXED_NOW,
                    category_id=explicit_category_id,
                ),
            )
            retired_organisation = create_organisation(
                admin_session,
                OrganisationInput(
                    tenant_id=tenant.id,
                    code="OLD",
                    short_name="Old",
                    name_en="Old Health Board",
                    created_at=FIXED_NOW,
                    retired_at=ended_at,
                ),
            )
            explicit_tag_id = UUID("01960000-0000-7000-8000-000000000130")
            tag = create_tag(
                admin_session,
                TagInput(
                    tenant_id=tenant.id,
                    name_en="Data sharing",
                    name_cy="Rhannu data",
                    created_at=FIXED_NOW,
                    tag_id=explicit_tag_id,
                ),
            )
        admin_session.commit()
        assert (
            retired_organisation.national,
            retired_organisation.retired_at,
            retired_organisation.updated_at,
        ) == (False, ended_at, ended_at)
        assert (tag.id, tag.retired_at, tag.updated_at) == (explicit_tag_id, None, FIXED_NOW)
        assert (retired_family.name_cy, retired_family.retired_at, retired_family.updated_at) == (
            None,
            ended_at,
            ended_at,
        )
        assert (category.id, category.retired_at, category.updated_at) == (
            explicit_category_id,
            None,
            FIXED_NOW,
        )


@pytest.mark.usefixtures("database_url")
def test_seeded_rows_satisfy_app_rls_isolation(
    worker_database: str,
    sessions: sessionmaker[Session],
) -> None:
    result = run_seed(harness.admin_url(worker_database), now=FIXED_NOW, environ=SEED_ENV)
    dhcw = next(t for t in result.tenants if t.slug == DHCW_SLUG)
    cwm_aur = next(t for t in result.tenants if t.slug == CWM_AUR_SLUG)
    cwm_aur_admin = next(p for p in result.personas if p.key == "cwm_aur_admin")
    multi_tenant = next(p for p in result.personas if p.key == "multi_tenant_member")
    dhcw_ended = next(p for p in result.personas if p.key == "dhcw_ended_member")
    dhcw_admin = next(p for p in result.personas if p.key == "dhcw_admin_primary")

    with sessions(info=session_info(tenant_id=dhcw.id)) as session:
        assert list(session.scalars(select(Tenant.id))) == [dhcw.id]
        assert set(session.scalars(select(TenantScope.tenant_id))) == {dhcw.id}
        assert set(session.scalars(select(Role.tenant_id))) == {dhcw.id}
        assert set(session.scalars(select(RolePermission.tenant_id))) == {dhcw.id}
        assert set(session.scalars(select(Invitation.tenant_id))) == {dhcw.id}
        assert set(session.scalars(select(ChangeSet.tenant_id))) == {dhcw.id}
        assert set(session.scalars(select(ChangeSummary.tenant_id))) == {dhcw.id}
        assert set(session.scalars(select(Family.tenant_id))) == {dhcw.id}
        assert set(session.scalars(select(Category.tenant_id))) == {dhcw.id}
        assert set(session.scalars(select(Organisation.tenant_id))) == {dhcw.id}
        assert set(session.scalars(select(Tag.tenant_id))) == {dhcw.id}
        assert set(session.scalars(select(Roadmap.tenant_id))) == {dhcw.id}
        for model in (RoadmapItem, ItemTag, ItemOrganisation):
            assert set(session.scalars(select(model.tenant_id))) == {dhcw.id}, model

        dhcw_people = set(session.scalars(select(Person.id)))
        assert {dhcw_admin.id, multi_tenant.id, dhcw_ended.id} <= dhcw_people
        assert cwm_aur_admin.id not in dhcw_people

        dhcw_identity_people = set(session.scalars(select(Identity.person_id)))
        assert {dhcw_admin.id, multi_tenant.id} <= dhcw_identity_people
        assert dhcw_ended.id not in dhcw_identity_people
        assert cwm_aur_admin.id not in dhcw_identity_people

        active_member_people = set(session.scalars(select(Membership.person_id)))
        assert dhcw_ended.id not in active_member_people
        all_member_people = set(
            session.scalars(select(Membership.person_id).execution_options(include_ended=True))
        )
        assert dhcw_ended.id in all_member_people

    with sessions(info=session_info(tenant_id=cwm_aur.id)) as session:
        assert list(session.scalars(select(Tenant.id))) == [cwm_aur.id]
        cwm_people = set(session.scalars(select(Person.id)))
        assert {cwm_aur_admin.id, multi_tenant.id} <= cwm_people
        assert dhcw_admin.id not in cwm_people
        assert set(session.scalars(select(Invitation.tenant_id))) == {cwm_aur.id}
        for model in (Roadmap, RoadmapItem, ItemTag, ItemOrganisation):
            assert set(session.scalars(select(model.tenant_id))) == {cwm_aur.id}, model

    with sessions(info=session_info(person_id=multi_tenant.id)) as session:
        assert set(session.scalars(select(Tenant.id))) == {dhcw.id, cwm_aur.id}
    with sessions(info=session_info(person_id=dhcw_ended.id)) as session:
        assert list(session.scalars(select(Tenant.id))) == []
        assert list(session.scalars(select(Person.id))) == [dhcw_ended.id]


@pytest.mark.usefixtures("database_url")
def test_item_factories_take_deterministic_ids_and_timestamps(worker_database: str) -> None:
    item_id = UUID("01960000-0000-7000-8000-000000000136")
    item_tag_id = UUID("01960000-0000-7000-8000-000000000137")
    item_organisation_id = UUID("01960000-0000-7000-8000-000000000138")
    roadmap_id = UUID("01960000-0000-7000-8000-000000000139")
    with harness.admin_session(worker_database) as admin_session:
        tenant, _person, _roles = _bootstrap_factory_tenant(admin_session, slug="item-tenant")
        with system_lists_change_set(
            admin_session, tenant.id, ChangeSetRequest.seeded(DEFAULT_SEED, "factory:item-lists")
        ):
            tag = create_tag(
                admin_session,
                TagInput(tenant_id=tenant.id, name_en="Accessibility", created_at=FIXED_NOW),
            )
            organisation = create_organisation(
                admin_session,
                OrganisationInput(
                    tenant_id=tenant.id,
                    code="PHW",
                    short_name="Public Health Wales",
                    name_en="Public Health Wales",
                    created_at=FIXED_NOW,
                ),
            )
        with system_roadmap_change_set(
            admin_session,
            tenant.id,
            roadmap_id,
            ChangeSetRequest.seeded(DEFAULT_SEED, "factory:item-roadmap"),
        ):
            create_roadmap(
                admin_session,
                RoadmapInput(
                    tenant_id=tenant.id,
                    roadmap_id=roadmap_id,
                    short_name="Items",
                    slug="items",
                    title_en="Items",
                    created_at=FIXED_NOW,
                ),
            )
            item = create_roadmap_item(
                admin_session,
                RoadmapItemInput(
                    tenant_id=tenant.id,
                    roadmap_id=roadmap_id,
                    placement="next",
                    position=1,
                    title_en="Test results",
                    title_cy="Canlyniadau profion",
                    details_en="Blood tests\n- Then scans",
                    created_at=FIXED_NOW,
                    item_id=item_id,
                ),
            )
            item_tag = create_item_tag(
                admin_session,
                ItemTagInput(
                    tenant_id=tenant.id,
                    roadmap_id=roadmap_id,
                    item_id=item.id,
                    tag_id=tag.id,
                    created_at=FIXED_NOW,
                    item_tag_id=item_tag_id,
                ),
            )
            item_organisation = create_item_organisation(
                admin_session,
                ItemOrganisationInput(
                    tenant_id=tenant.id,
                    roadmap_id=roadmap_id,
                    item_id=item.id,
                    organisation_id=organisation.id,
                    created_at=FIXED_NOW,
                    item_organisation_id=item_organisation_id,
                ),
            )
        admin_session.commit()

        assert (item.id, item.created_at, item.updated_at, item.details_cy) == (
            item_id,
            FIXED_NOW,
            FIXED_NOW,
            None,
        )
        assert (item_tag.id, item_tag.item_id, item_tag.created_at) == (
            item_tag_id,
            item_id,
            FIXED_NOW,
        )
        assert (
            item_organisation.id,
            item_organisation.organisation_id,
            item_organisation.created_at,
        ) == (item_organisation_id, organisation.id, FIXED_NOW)
        [content] = admin_session.scalars(
            select(Snapshot.content)
            .join(
                ChangeSet,
                and_(
                    ChangeSet.tenant_id == Snapshot.tenant_id,
                    ChangeSet.id == Snapshot.change_set_id,
                ),
            )
            .where(ChangeSet.scope == "roadmap", ChangeSet.scope_id == roadmap_id)
        ).all()
        [snapshotted] = content["items"]
        assert (snapshotted["id"], snapshotted["tag_ids"], snapshotted["organisation_ids"]) == (
            str(item_id),
            [str(tag.id)],
            [str(organisation.id)],
        )
