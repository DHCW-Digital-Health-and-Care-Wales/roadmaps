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
# Matches `len(_SnapshotColumns)`; `_read_snapshot` slices this prefix from stored-snapshot rows.
_SNAPSHOT_COLUMN_COUNT: Final = 9
type _SnapshotRow = Row[*_SnapshotColumns]
type _SnapshotSelect = Select[*_SnapshotColumns]
type _StoredSnapshotColumns = tuple[*_SnapshotColumns, int, dict[str, Any]]
type _StoredSnapshotRow = Row[*_StoredSnapshotColumns]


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


def _join_author[*Ts](statement: Select[*Ts]) -> Select[*Ts]:
    """Outer-joins `people` on person-authored change sets so unseen rows never drop a snapshot."""
    return statement.outerjoin(
        Person,
        (ChangeSet.actor_kind == "person") & (Person.id == ChangeSet.actor_person_id),
    )


def _join_change_set_and_author[*Ts](statement: Select[*Ts]) -> Select[*Ts]:
    """Joins a roadmap `Snapshot` to its `ChangeSet` and outer-joined `Person` author."""
    return _join_author(
        statement.join(
            ChangeSet,
            (ChangeSet.tenant_id == Snapshot.tenant_id)
            & (ChangeSet.id == Snapshot.change_set_id)
            & (ChangeSet.scope == "roadmap")
            & (ChangeSet.scope_id == Snapshot.scope_id),
        )
    )


def _saved_select(
    tenant_id: UUID,
    roadmap_id: UUID,
    *,
    limit: int,
    before_revision: int | None,
) -> _SnapshotSelect:
    """All saved snapshots of one roadmap, newest `change_sets.revision` first, `limit + 1`."""
    latest_pubs = latest_publications_select(tenant_id, roadmap_id).subquery("latest_publications")
    # Starts from `ChangeSet` so readers (and the EXPLAIN index-walk test) see the
    # `uq_change_sets_roadmap_revision` backwards scan directly.
    statement = (
        _join_author(
            _snapshot_select(latest_pubs, ChangeSet.revision)
            .select_from(ChangeSet)
            .join(
                Snapshot,
                (Snapshot.tenant_id == ChangeSet.tenant_id)
                & (Snapshot.change_set_id == ChangeSet.id)
                & (Snapshot.scope == "roadmap")
                & (Snapshot.scope_id == ChangeSet.scope_id),
            )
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
        _join_change_set_and_author(
            _snapshot_select(latest_pubs, latest_pubs.c.last_publish_revision)
            .select_from(latest_pubs)
            .join(
                Snapshot,
                (Snapshot.tenant_id == tenant_id)
                & (Snapshot.scope == "roadmap")
                & (Snapshot.scope_id == roadmap_id)
                & (Snapshot.id == latest_pubs.c.snapshot_id),
            )
        )
        .order_by(latest_pubs.c.last_publish_revision.desc())
        .limit(limit + 1)
    )
    if before_revision is not None:
        statement = statement.where(latest_pubs.c.last_publish_revision < before_revision)
    return statement


def _read_snapshot(row: _SnapshotRow | _StoredSnapshotRow) -> ReadSnapshot:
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
    ) = row[:_SNAPSHOT_COLUMN_COUNT]
    return ReadSnapshot(
        id=snapshot_id,
        revision=revision,
        kind=_snapshot_kind(kind),
        created_at=created_at,
        author=SnapshotAuthor(kind=_author_kind(actor_kind), display_name=author_display_name),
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
            _join_change_set_and_author(
                _snapshot_select(latest_pubs, ChangeSet.revision)
                .add_columns(
                    Snapshot.schema_version.label("schema_version"),
                    Snapshot.content.label("content"),
                )
                .select_from(Snapshot)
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
        return ReadStoredSnapshot(
            snapshot=_read_snapshot(row),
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
            else _saved_select(
                self._tenant_id, roadmap_id, limit=limit, before_revision=before_revision
            )
        )
        return self._page(statement, limit=limit)

    def list_saves_where(
        self,
        roadmap_id: UUID,
        condition: ColumnElement[bool],
        *,
        limit: int,
        before_revision: int | None,
    ) -> ReadSnapshotsPage:
        """As `list_snapshots`, of the saves whose `ChangeSet` meets `condition` alone."""
        statement = _saved_select(
            self._tenant_id, roadmap_id, limit=limit, before_revision=before_revision
        )
        return self._page(statement.where(condition), limit=limit)

    def _page(self, statement: _SnapshotSelect, *, limit: int) -> ReadSnapshotsPage:
        """Runs a `limit + 1` select: its first `limit` snapshots, and the cursor if more exist."""
        rows = self._session.execute(statement).all()
        emitted = rows[:limit]
        return ReadSnapshotsPage(
            snapshots=tuple(_read_snapshot(row) for row in emitted),
            next_before_revision=emitted[-1].cursor_revision if len(rows) > limit else None,
        )
