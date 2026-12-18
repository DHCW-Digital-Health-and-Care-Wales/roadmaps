"""A roadmap's stored snapshots and publication history (ADR-015 _History_, STY-223, STY-184).

Under tenant-scoped row-level security, read in either save-revision order
(`published_only=False`, walking `uq_change_sets_roadmap_revision`, unfiltered by
`schema_version`) or distinct published-version order (`published_only=True`, deduplicating
per snapshot by latest publish change-set revision before applying the cursor so a
republished version never recurs on a later page; STY-184 D4, D5, D7, D9, D10). Authors
join `people` via `LEFT OUTER JOIN` so an unseen person row under `people` RLS never drops
a snapshot, and never touch `identities`. Never ends a transaction (ADR-017 _Layering_).
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final, Literal, cast, get_args
from uuid import UUID

from sqlalchemy import ColumnElement, Row, Select, Subquery, label, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.orm import Session, aliased
from sqlalchemy.sql.elements import SQLCoreOperations

from roadmaps_api.models import ChangeSet, Person, Publication, Snapshot

# Closed set of all nine snapshot-storing roadmap change-set kinds (`STY-184` D8).
# A `type` statement so the OpenAPI document names it once.
type SnapshotKind = Literal[
    "create",
    "import",
    "save",
    "discard",
    "restore",
    "retire",
    "reinstate",
    "migration",
    "redaction",
]
SNAPSHOT_KINDS: Final[frozenset[str]] = frozenset(get_args(SnapshotKind.__value__))

# Closed set of change-set actor kinds (`STY-184` D5).
type SnapshotAuthorKind = Literal["person", "platform_job", "system"]
SNAPSHOT_AUTHOR_KINDS: Final[frozenset[str]] = frozenset(get_args(SnapshotAuthorKind.__value__))

_PUBLISH_CHANGE_SET: Final = aliased(ChangeSet, name="publish_change_set")

type _SnapshotColumns = tuple[
    UUID,
    int,
    str,
    datetime,
    str,
    str | None,
    str | None,
    datetime | None,
    int,
]
type _SnapshotRow = Row[*_SnapshotColumns]
type _SnapshotSelect = Select[*_SnapshotColumns]


@dataclass(frozen=True)
class SnapshotAuthor:
    """Who authored a snapshot: kind and optional display name, never email or raw `actor_ref`."""

    kind: SnapshotAuthorKind
    display_name: str | None


@dataclass(frozen=True)
class ReadSnapshot:
    """One stored roadmap snapshot's metadata as read from PostgreSQL (without roadmap markers)."""

    id: UUID
    revision: int
    kind: SnapshotKind
    created_at: datetime
    author: SnapshotAuthor
    note: str | None
    last_published_at: datetime | None


@dataclass(frozen=True)
class ReadSnapshotsPage:
    """One keyset-paginated page of roadmap snapshots and the next cursor, if more rows exist."""

    snapshots: tuple[ReadSnapshot, ...]
    next_before_revision: int | None


@dataclass(frozen=True)
class ReadStoredSnapshot:
    """One stored roadmap snapshot's metadata together with its raw schema version and JSONB."""

    snapshot: ReadSnapshot
    tenant_id: UUID
    roadmap_id: UUID
    schema_version: int
    content: dict[str, Any]


def _outer[T](column: SQLCoreOperations[T]) -> ColumnElement[T | None]:
    """Marks an outer-joined `NOT NULL` column nullable for static typing."""
    return cast("ColumnElement[T | None]", column)


def _snapshot_kind(raw: str) -> SnapshotKind:
    if raw not in SNAPSHOT_KINDS:  # pragma: no cover - DB CHECK and sign-off restrict kinds
        msg = "Unexpected snapshot change-set kind."
        raise RuntimeError(msg)
    return cast("SnapshotKind", raw)


def _author_kind(raw: str) -> SnapshotAuthorKind:
    if raw not in SNAPSHOT_AUTHOR_KINDS:  # pragma: no cover - DB CHECK restricts actor_kind
        msg = "Unexpected change-set actor kind."
        raise RuntimeError(msg)
    return cast("SnapshotAuthorKind", raw)


def latest_publications_select(
    tenant_id: UUID,
    roadmap_id: UUID,
    *,
    snapshot_id: UUID | None = None,
) -> Select[UUID, datetime, int]:
    """Each published snapshot's latest publication by its publish change set's roadmap revision.

    Deduplicates per `snapshot_id` (`DISTINCT ON`) before any cursor or limit predicate so a
    republished snapshot appears once at its latest publish revision and never recurs on a
    later page (`STY-184` D9, D10). Passing `snapshot_id` narrows the subquery for a single
    snapshot read while keeping the exact same `DISTINCT ON` ordering (`STY-184` S5).
    Because each `'publish'` change set on a roadmap has a strictly unique revision
    (`uq_change_sets_roadmap_revision`) and inserts at most one publication
    (`uq_publications_tenant_id_roadmap_id_active` and
    `ck_publications_ended_by_another_change_set`), the ordering has no ties and matches the
    active publication's `published_at` whenever that snapshot is currently published.

    Callers executing a statement containing this query must pass
    `.execution_options(include_ended=True)` so `SoftEndMixin` retains ended publications.
    """
    statement = (
        select(
            Publication.snapshot_id.label("snapshot_id"),
            Publication.published_at.label("last_published_at"),
            _PUBLISH_CHANGE_SET.revision.label("last_publish_revision"),
        )
        # SQLAlchemy 2.1 deprecated Select.distinct(expr) (fatal under filterwarnings=["error"]).
        .ext(distinct_on(Publication.snapshot_id))
        .select_from(Publication)
        .join(
            _PUBLISH_CHANGE_SET,
            (_PUBLISH_CHANGE_SET.tenant_id == Publication.tenant_id)
            & (_PUBLISH_CHANGE_SET.id == Publication.published_by_change_set_id)
            & (_PUBLISH_CHANGE_SET.scope == "roadmap")
            & (_PUBLISH_CHANGE_SET.scope_id == Publication.roadmap_id),
        )
        .where(
            Publication.tenant_id == tenant_id,
            Publication.roadmap_id == roadmap_id,
        )
        .order_by(Publication.snapshot_id, _PUBLISH_CHANGE_SET.revision.desc())
    )
    if snapshot_id is not None:
        statement = statement.where(Publication.snapshot_id == snapshot_id)
    return statement


def _snapshot_select(
    latest_pubs: Subquery,
    cursor_revision: SQLCoreOperations[int],
) -> _SnapshotSelect:
    """Shared nine-column snapshot projection, keeping ended `publications` (`include_ended`)."""
    return select(
        Snapshot.id.label("id"),
        ChangeSet.revision.label("revision"),
        ChangeSet.kind.label("kind"),
        Snapshot.created_at.label("created_at"),
        ChangeSet.actor_kind.label("actor_kind"),
        _outer(Person.display_name).label("author_display_name"),
        ChangeSet.note.label("note"),
        _outer(latest_pubs.c.last_published_at).label("last_published_at"),
        label("cursor_revision", cursor_revision),
    ).execution_options(include_ended=True)


def _list_all_select(
    tenant_id: UUID,
    roadmap_id: UUID,
    *,
    limit: int,
    before_revision: int | None,
) -> _SnapshotSelect:
    """All saved snapshots of one roadmap, newest `change_sets.revision` first, `limit + 1`."""
    latest_pubs = latest_publications_select(tenant_id, roadmap_id).subquery("latest_publications")
    statement = (
        _snapshot_select(latest_pubs, ChangeSet.revision)
        .select_from(ChangeSet)
        .join(
            Snapshot,
            (Snapshot.tenant_id == ChangeSet.tenant_id)
            & (Snapshot.change_set_id == ChangeSet.id)
            & (Snapshot.scope == "roadmap")
            & (Snapshot.scope_id == ChangeSet.scope_id),
        )
        .outerjoin(
            Person,
            (ChangeSet.actor_kind == "person") & (Person.id == ChangeSet.actor_person_id),
        )
        .outerjoin(latest_pubs, latest_pubs.c.snapshot_id == Snapshot.id)
        .where(
            ChangeSet.tenant_id == tenant_id,
            ChangeSet.scope == "roadmap",
            ChangeSet.scope_id == roadmap_id,
        )
        .order_by(ChangeSet.revision.desc())
        .limit(limit + 1)
    )
    if before_revision is not None:
        statement = statement.where(ChangeSet.revision < before_revision)
    return statement


def _list_published_select(
    tenant_id: UUID,
    roadmap_id: UUID,
    *,
    limit: int,
    before_revision: int | None,
) -> _SnapshotSelect:
    """Distinct published snapshots of one roadmap, latest publish revision first, `limit + 1`."""
    latest_pubs = latest_publications_select(tenant_id, roadmap_id).subquery("latest_publications")
    statement = (
        _snapshot_select(latest_pubs, latest_pubs.c.last_publish_revision)
        .select_from(latest_pubs)
        .join(
            Snapshot,
            (Snapshot.tenant_id == tenant_id)
            & (Snapshot.scope == "roadmap")
            & (Snapshot.scope_id == roadmap_id)
            & (Snapshot.id == latest_pubs.c.snapshot_id),
        )
        .join(
            ChangeSet,
            (ChangeSet.tenant_id == Snapshot.tenant_id)
            & (ChangeSet.id == Snapshot.change_set_id)
            & (ChangeSet.scope == "roadmap")
            & (ChangeSet.scope_id == Snapshot.scope_id),
        )
        .outerjoin(
            Person,
            (ChangeSet.actor_kind == "person") & (Person.id == ChangeSet.actor_person_id),
        )
        .order_by(latest_pubs.c.last_publish_revision.desc())
        .limit(limit + 1)
    )
    if before_revision is not None:
        statement = statement.where(latest_pubs.c.last_publish_revision < before_revision)
    return statement


def _build_read_snapshot(  # noqa: PLR0913 - exact 8 snapshot metadata columns
    *,
    snapshot_id: UUID,
    revision: int,
    kind: str,
    created_at: datetime,
    actor_kind: str,
    author_display_name: str | None,
    note: str | None,
    last_published_at: datetime | None,
) -> ReadSnapshot:
    return ReadSnapshot(
        id=snapshot_id,
        revision=revision,
        kind=_snapshot_kind(kind),
        created_at=created_at,
        author=SnapshotAuthor(kind=_author_kind(actor_kind), display_name=author_display_name),
        note=note,
        last_published_at=last_published_at,
    )


def _read_snapshot(row: _SnapshotRow) -> ReadSnapshot:
    (
        snapshot_id,
        revision,
        kind,
        created_at,
        actor_kind,
        author_display_name,
        note,
        last_published_at,
        _cursor_revision,
    ) = row
    return _build_read_snapshot(
        snapshot_id=snapshot_id,
        revision=revision,
        kind=kind,
        created_at=created_at,
        actor_kind=actor_kind,
        author_display_name=author_display_name,
        note=note,
        last_published_at=last_published_at,
    )


class RoadmapSnapshotsRepository:
    """One tenant's stored roadmap snapshots, paged or read individually."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def get_snapshot(self, roadmap_id: UUID, snapshot_id: UUID) -> ReadStoredSnapshot | None:
        """One stored roadmap snapshot's metadata and raw payload, or `None` if absent.

        Matches `(tenant_id, scope='roadmap', scope_id=roadmap_id, id=snapshot_id)` so a
        snapshot of another roadmap, another tenant, or scope `'lists'` returns `None`.
        Unfiltered by `schema_version` so callers can refuse non-v2 snapshots with `409`
        (`STY-184` S3, D7).
        """
        latest_pubs = latest_publications_select(
            self._tenant_id, roadmap_id, snapshot_id=snapshot_id
        ).subquery("latest_publications")
        statement = (
            select(
                Snapshot.id.label("id"),
                Snapshot.tenant_id.label("tenant_id"),
                Snapshot.scope_id.label("roadmap_id"),
                ChangeSet.revision.label("revision"),
                ChangeSet.kind.label("kind"),
                Snapshot.created_at.label("created_at"),
                ChangeSet.actor_kind.label("actor_kind"),
                _outer(Person.display_name).label("author_display_name"),
                ChangeSet.note.label("note"),
                _outer(latest_pubs.c.last_published_at).label("last_published_at"),
                Snapshot.schema_version.label("schema_version"),
                Snapshot.content.label("content"),
            )
            .execution_options(include_ended=True)
            .select_from(Snapshot)
            .join(
                ChangeSet,
                (ChangeSet.tenant_id == Snapshot.tenant_id)
                & (ChangeSet.id == Snapshot.change_set_id)
                & (ChangeSet.scope == "roadmap")
                & (ChangeSet.scope_id == Snapshot.scope_id),
            )
            .outerjoin(
                Person,
                (ChangeSet.actor_kind == "person") & (Person.id == ChangeSet.actor_person_id),
            )
            .outerjoin(latest_pubs, latest_pubs.c.snapshot_id == Snapshot.id)
            .where(
                Snapshot.tenant_id == self._tenant_id,
                Snapshot.scope == "roadmap",
                Snapshot.scope_id == roadmap_id,
                Snapshot.id == snapshot_id,
            )
        )
        row = self._session.execute(statement).one_or_none()
        if row is None:
            return None
        if row.roadmap_id is None:  # pragma: no cover - scope='roadmap' CHECK keeps scope_id set
            msg = "Roadmap snapshot row has no roadmap id."
            raise RuntimeError(msg)
        return ReadStoredSnapshot(
            snapshot=_build_read_snapshot(
                snapshot_id=row.id,
                revision=row.revision,
                kind=row.kind,
                created_at=row.created_at,
                actor_kind=row.actor_kind,
                author_display_name=row.author_display_name,
                note=row.note,
                last_published_at=row.last_published_at,
            ),
            tenant_id=row.tenant_id,
            roadmap_id=row.roadmap_id,
            schema_version=row.schema_version,
            content=row.content,
        )

    def list_snapshots(
        self,
        roadmap_id: UUID,
        *,
        limit: int,
        before_revision: int | None = None,
        published_only: bool = False,
    ) -> ReadSnapshotsPage:
        """Returns up to `limit` snapshots and the next cursor revision if more rows exist."""
        statement = (
            _list_published_select(
                self._tenant_id, roadmap_id, limit=limit, before_revision=before_revision
            )
            if published_only
            else _list_all_select(
                self._tenant_id, roadmap_id, limit=limit, before_revision=before_revision
            )
        )
        rows = self._session.execute(statement).all()
        has_more = len(rows) > limit
        emitted = rows[:limit]
        next_before_revision = emitted[-1].cursor_revision if has_more else None
        return ReadSnapshotsPage(
            snapshots=tuple(_read_snapshot(row) for row in emitted),
            next_before_revision=next_before_revision,
        )
