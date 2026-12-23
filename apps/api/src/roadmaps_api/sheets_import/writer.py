"""Writes a validated plan into an empty tenant, as one batch, in one transaction (STY-165).

The import connects as a login of `roadmaps_migrator`, from
`ROADMAPS_MIGRATION_DATABASE_URL`, with `JOB_DEADLINES`, and switches to `roadmaps_owner`
for the transaction alone (ADR-015 _STY-165 amendments_). It refuses, before switching,
a superuser, a login bypassing row-level security, a login of any other role and a
session with triggers off, so forced row-level security and every history trigger hold
throughout. It finds the tenant by its exact slug (`app.public_tenant_slug`), sets
`app.tenant_id` for the transaction, locks the tenant's lists scope and refuses a tenant
with any lists history, list entry or roadmap, so a second import waits for the first
and then finds it.

It writes, as a `'system'` actor named `sheets-import:<run>` under one `batch_ref`, one
`'lists'` change set of kind `'import'` (the built-in categories and organisations, the
sheet's families and tags), then for each roadmap one `'roadmap'` `'import'` change set
(the roadmap, its items and their links) and, when it is published, a `'publish'` change
set pinning the snapshot the import stored. The sign-off routines store the snapshots
and the triggers the change summaries. Anything the database refuses rolls the whole
transaction back.
"""

import hashlib
import re
from collections.abc import Generator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass
from enum import StrEnum
from typing import Final
from uuid import UUID, uuid7

from sqlalchemy import Connection, Engine, TextClause, exists, or_, select, text
from sqlalchemy.orm import Session

from roadmaps_api.database import (
    JOB_DEADLINES,
    PUBLIC_TENANT_SLUG_SETTING,
    TENANT_SETTING,
    create_database_engine,
)
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import (
    Category,
    Family,
    ItemOrganisation,
    ItemTag,
    Organisation,
    Publication,
    Roadmap,
    RoadmapItem,
    Snapshot,
    Tag,
    Tenant,
    TenantScope,
)
from roadmaps_api.roles import MIGRATION_ROLE, OWNER_ROLE
from roadmaps_api.settings import DatabaseMode
from roadmaps_api.sheets_import.plan import ImportPlan, PlannedItem, PlannedRoadmap

# Cloud Run sets it in a job's task to the execution's name.
CLOUD_RUN_EXECUTION: Final = "CLOUD_RUN_EXECUTION"
ACTOR_REF_PREFIX: Final = "sheets-import:"
# A Cloud Run resource name: lower-case letters, digits and inner hyphens, at most 63.
_EXECUTION_NAME: Final = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", re.ASCII)

_SET_LOCAL: Final = text("SELECT set_config(:setting, :value, true)")
# The login itself, not the role it switches to: not a superuser, not bypassing row-level
# security, a member of the migration role, and its session's triggers on.
_LOGIN_IS_SAFE: Final = text(
    "SELECT NOT rolsuper AND NOT rolbypassrls"
    " AND pg_has_role(session_user, :migrator, 'MEMBER')"
    " AND current_setting('session_replication_role') = 'origin'"
    " FROM pg_roles WHERE rolname = session_user"
)
_OPEN_LISTS: Final = text(
    "SELECT change_set_id FROM public.open_lists_change_set_internal("
    " :tenant_id, 'import', 'system', NULL, :actor_ref, :key, :request_hash, NULL, :batch_ref)"
)
_SIGN_OFF_LISTS: Final = text(
    "SELECT public.sign_off_lists_change_set_internal(:tenant_id, :change_set_id)"
)
_OPEN_ROADMAP: Final = text(
    "SELECT change_set_id FROM public.open_roadmap_change_set_internal("
    " :tenant_id, :roadmap_id, :kind, 'system', NULL, :actor_ref, :key, :request_hash, NULL,"
    " :batch_ref)"
)
_SIGN_OFF_ROADMAP: Final = text(
    "SELECT public.sign_off_roadmap_change_set_internal(:tenant_id, :change_set_id)"
)


class Refusal(StrEnum):
    TENANT_MISSING = "tenant.missing"
    TENANT_NOT_EMPTY = "tenant.not_empty"
    UNSAFE_LOGIN = "login.unsafe"


class ImportRefusedError(Exception):
    """The import refused its target before writing anything."""

    def __init__(self, refusal: Refusal) -> None:
        super().__init__(refusal.value)
        self.refusal = refusal


@dataclass(frozen=True)
class Written:
    batch_ref: UUID
    roadmaps: int
    published: int
    items: int
    families: int
    tags: int


def run_id(environ: Mapping[str, str]) -> str:
    """The Cloud Run execution the job runs as, or a fresh UUIDv7 outside Cloud Run.

    An execution name Cloud Run never gives is refused, never cleaned: it is written into
    every change set's `actor_ref` and printed.
    """
    execution = environ.get(CLOUD_RUN_EXECUTION)
    if execution is None:
        return str(uuid7())
    if _EXECUTION_NAME.fullmatch(execution) is None:
        msg = f"{CLOUD_RUN_EXECUTION} is not a Cloud Run execution name"
        raise ValueError(msg)
    return execution


def import_engine(url: str, mode: DatabaseMode = DatabaseMode.PASSWORD) -> Engine:
    """The migration login's engine, its network waits bounded and its statements not."""
    return create_database_engine(url, JOB_DEADLINES, mode=mode)


@dataclass(frozen=True)
class _Batch:
    tenant_id: UUID
    batch_ref: UUID
    actor_ref: str

    def params(self, key: str) -> dict[str, object]:
        """A change set's parameters: its key in this batch, and the key's hash."""
        idempotency_key = f"{ACTOR_REF_PREFIX}{self.batch_ref}:{key}"
        return {
            "tenant_id": self.tenant_id,
            "actor_ref": self.actor_ref,
            "batch_ref": self.batch_ref,
            "key": idempotency_key,
            "request_hash": hashlib.sha256(idempotency_key.encode()).digest(),
        }


@dataclass(frozen=True)
class _ListIds:
    categories: Mapping[str, UUID]
    organisations: Mapping[str, UUID]
    families: Mapping[str, UUID]
    tags: Mapping[str, UUID]


def write_plan(engine: Engine, plan: ImportPlan, *, tenant_slug: str, run_id: str) -> Written:
    """Writes the plan into the tenant the slug names, or raises having written nothing."""
    batch_ref = uuid7()
    with engine.begin() as connection:
        tenant_id = _claim_empty_tenant(connection, tenant_slug)
        batch = _Batch(
            tenant_id=tenant_id, batch_ref=batch_ref, actor_ref=ACTOR_REF_PREFIX + run_id
        )
        with Session(bind=connection, autoflush=False) as session:
            lists = _write_lists(session, batch, plan)
            for roadmap in plan.roadmaps:
                _write_roadmap(session, batch, lists, roadmap)
    return Written(
        batch_ref=batch_ref,
        roadmaps=len(plan.roadmaps),
        published=sum(roadmap.published for roadmap in plan.roadmaps),
        items=sum(len(roadmap.items) for roadmap in plan.roadmaps),
        families=len(plan.families),
        tags=len(plan.tags),
    )


def _claim_empty_tenant(connection: Connection, tenant_slug: str) -> UUID:
    """As the owner, the tenant's id, its lists scope locked, when it holds nothing yet."""
    if not connection.execute(_LOGIN_IS_SAFE, {"migrator": MIGRATION_ROLE}).scalar():
        raise ImportRefusedError(Refusal.UNSAFE_LOGIN)
    connection.execute(text(f"SET LOCAL ROLE {OWNER_ROLE}"))
    connection.execute(_SET_LOCAL, {"setting": PUBLIC_TENANT_SLUG_SETTING, "value": tenant_slug})
    tenant_id = connection.scalar(select(Tenant.id).where(Tenant.slug == tenant_slug))
    if tenant_id is None:
        raise ImportRefusedError(Refusal.TENANT_MISSING)
    connection.execute(_SET_LOCAL, {"setting": TENANT_SETTING, "value": str(tenant_id)})
    # The lock a lists change set takes, held from here, so a second import waits.
    revision = connection.scalar(
        select(TenantScope.revision)
        .where(TenantScope.tenant_id == tenant_id, TenantScope.scope == "lists")
        .with_for_update()
    )
    populated = connection.scalar(
        select(
            or_(
                *(
                    exists().where(model.tenant_id == tenant_id)
                    for model in (Family, Category, Organisation, Tag, Roadmap)
                )
            )
        )
    )
    if revision != 0 or populated:
        raise ImportRefusedError(Refusal.TENANT_NOT_EMPTY)
    return tenant_id


@contextmanager
def _change_set(
    session: Session, opens: TextClause, signs_off: TextClause, params: dict[str, object]
) -> Generator[UUID]:
    change_set_id: UUID = session.execute(opens, params).scalar_one()
    yield change_set_id
    session.flush()
    session.execute(signs_off, {"tenant_id": params["tenant_id"], "change_set_id": change_set_id})


def _write_lists(session: Session, batch: _Batch, plan: ImportPlan) -> _ListIds:
    tenant_id = batch.tenant_id
    with _change_set(session, _OPEN_LISTS, _SIGN_OFF_LISTS, batch.params("lists")):
        categories = {
            category.key: Category(
                tenant_id=tenant_id,
                key=category.key,
                position=category.position,
                name_en=category.name_en,
                name_cy=category.name_cy,
            )
            for category in plan.categories
        }
        # Welsh short names wait on STY-158 D5.
        organisations = {
            organisation.code: Organisation(
                tenant_id=tenant_id,
                code=organisation.code,
                short_name=organisation.short_name_en,
                name_en=organisation.name_en,
                name_cy=organisation.name_cy,
                national=organisation.national,
            )
            for organisation in plan.organisations
        }
        families = {
            family.key: Family(
                tenant_id=tenant_id,
                name_en=family.name.en,
                name_cy=family.name.cy,
                colour=family.colour,
            )
            for family in plan.families
        }
        tags = {
            tag.key: Tag(tenant_id=tenant_id, name_en=tag.name.en, name_cy=tag.name.cy)
            for tag in plan.tags
        }
        for entries in (categories, organisations, families, tags):
            session.add_all(entries.values())
        session.flush()
    return _ListIds(
        categories={key: row.id for key, row in categories.items()},
        organisations={key: row.id for key, row in organisations.items()},
        families={key: row.id for key, row in families.items()},
        tags={key: row.id for key, row in tags.items()},
    )


def _write_roadmap(
    session: Session, batch: _Batch, lists: _ListIds, roadmap: PlannedRoadmap
) -> None:
    """Imports one roadmap and publishes it when the sheet does."""
    roadmap_id = uuid7()
    tenant_id = batch.tenant_id
    imported = {**batch.params(f"import:{roadmap_id}"), "roadmap_id": roadmap_id, "kind": "import"}
    with _change_set(session, _OPEN_ROADMAP, _SIGN_OFF_ROADMAP, imported) as change_set_id:
        session.add(_roadmap_row(tenant_id, roadmap_id, lists, roadmap))
        session.flush()
        session.add_all(_item_row(tenant_id, roadmap_id, item) for item in roadmap.items)
        session.flush()
        for item in roadmap.items:
            session.add_all(
                ItemTag(
                    tenant_id=tenant_id,
                    roadmap_id=roadmap_id,
                    item_id=item.id,
                    tag_id=lists.tags[key],
                )
                for key in item.tag_keys
            )
            session.add_all(
                ItemOrganisation(
                    tenant_id=tenant_id,
                    roadmap_id=roadmap_id,
                    item_id=item.id,
                    organisation_id=lists.organisations[code],
                )
                for code in item.organisation_codes
            )
    if not roadmap.published:
        return
    snapshot_id = session.scalars(
        select(Snapshot.id).where(
            Snapshot.tenant_id == tenant_id, Snapshot.change_set_id == change_set_id
        )
    ).one()
    publish = {**batch.params(f"publish:{roadmap_id}"), "roadmap_id": roadmap_id, "kind": "publish"}
    with _change_set(session, _OPEN_ROADMAP, _SIGN_OFF_ROADMAP, publish) as publish_id:
        session.add(
            Publication(
                tenant_id=tenant_id,
                roadmap_id=roadmap_id,
                snapshot_id=snapshot_id,
                published_by_change_set_id=publish_id,
            )
        )


def _en(localised: LocalisedText | None) -> str | None:
    return None if localised is None else localised.en


def _cy(localised: LocalisedText | None) -> str | None:
    return None if localised is None else localised.cy


def _roadmap_row(
    tenant_id: UUID, roadmap_id: UUID, lists: _ListIds, roadmap: PlannedRoadmap
) -> Roadmap:
    return Roadmap(
        id=roadmap_id,
        tenant_id=tenant_id,
        short_name=roadmap.short_name,
        slug=roadmap.slug,
        title_en=roadmap.title.en,
        title_cy=roadmap.title.cy,
        family_id=None if roadmap.family_key is None else lists.families[roadmap.family_key],
        category_id=(
            None if roadmap.category_key is None else lists.categories[roadmap.category_key]
        ),
        status_label_en=_en(roadmap.status_label),
        status_label_cy=_cy(roadmap.status_label),
        product_lead=roadmap.product_lead,
        last_updated=roadmap.last_updated,
        vision_en=_en(roadmap.vision),
        vision_cy=_cy(roadmap.vision),
        service_description_en=_en(roadmap.service_description),
        service_description_cy=_cy(roadmap.service_description),
        # A new roadmap's first revision, which its change set opened.
        revision=1,
    )


def _item_row(tenant_id: UUID, roadmap_id: UUID, item: PlannedItem) -> RoadmapItem:
    return RoadmapItem(
        id=item.id,
        tenant_id=tenant_id,
        roadmap_id=roadmap_id,
        placement=item.placement,
        position=item.position,
        title_en=item.title.en,
        title_cy=item.title.cy,
        description_en=_en(item.description),
        description_cy=_cy(item.description),
        expected_outcome_en=_en(item.expected_outcome),
        expected_outcome_cy=_cy(item.expected_outcome),
        phase_en=_en(item.phase),
        phase_cy=_cy(item.phase),
        details_en=_en(item.details),
        details_cy=_cy(item.details),
    )
