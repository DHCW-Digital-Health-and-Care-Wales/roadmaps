"""What the writes to a tenant's lists share: their open, a change's conflicts, and retiring.

A `PATCH` of an entry gives each field it changes the value the editor showed (`base`) and
the one it becomes (`value`), a bilingual field as one `{ en, cy }` pair, so a change to
either language since conflicts with a change to the other (STY-242 D9). Apart from
`roadmap_merge.FieldChange`, whose values a scratch edits.
"""

from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any, Literal
from uuid import UUID

from sqlalchemy.orm import Session

from roadmaps_api.authz import TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Category, Family, Organisation, Tag
from roadmaps_api.repositories.change_set import ChangeSetOpenResult, ListsChangeSetRepository
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.services.caller_membership import hold_caller_membership
from roadmaps_api.services.idempotency import request_hash as hash_of
from roadmaps_api.services.unique_violations import IDEMPOTENCY_CONFLICTS, answering_conflicts

# A list entry's field: English text or a colour, a flag, bilingual text, or none.
type ListFieldValue = str | bool | LocalisedText | None


def open_lists_change(
    session: Session, tenant: TenantContext, *, idempotency_key: UUID, request_hash: bytes
) -> tuple[ListsChangeSetRepository, ChangeSetOpenResult]:
    """Opens (or replays) the tenant's lists change set, then holds its caller's membership.

    A caller removed, disabled or moved to another role meanwhile is refused before a
    replay is answered or a list entry read (CHO-101). The scope's lock, taken by the open,
    then holds every other lists writer until the transaction ends.
    """
    change_sets = ListsChangeSetRepository(session, tenant.tenant_id)
    opened = change_sets.open(idempotency_key=str(idempotency_key), request_hash=request_hash)
    hold_caller_membership(session, tenant)
    return change_sets, opened


@dataclass(frozen=True)
class ListFieldChange[T: ListFieldValue]:
    """One field's change: the value it was edited from, and the value it becomes."""

    base: T
    value: T


def canonical(change: ListFieldChange[Any] | None) -> dict[str, object] | None:
    """The change as its request's hash holds it; `None` for a field not given."""
    if change is None:
        return None
    return {"base": on_the_wire(change.base), "value": on_the_wire(change.value)}


def value_after[T: ListFieldValue](change: ListFieldChange[T] | None, current: T) -> T:
    """The field's value once changed: the one it holds now, for a field not given."""
    return current if change is None else change.value


def refuse_conflicts(
    code: ErrorCode,
    fields: Mapping[str, tuple[ListFieldChange[Any] | None, ListFieldValue]],
) -> None:
    """Refuses with `code` each field given that someone else changed since its base.

    `fields` holds each field's change, if given, and the value it holds now, by its name on
    the wire. One that already holds the change's value is no conflict. The refusal names
    only what each field holds now, never a base or value sent.
    """
    conflicts = [
        {"field": field, "current": on_the_wire(current)}
        for field, (change, current) in fields.items()
        if change is not None and current not in {change.base, change.value}
    ]
    if conflicts:
        raise ApiError(code, {"conflicts": conflicts})


def listed[Entry: (Family, Category, Organisation, Tag)](entry: Entry | None) -> Entry:
    """The entry, if the tenant has it and still lists it (not retired); else not found."""
    if entry is None or entry.retired_at is not None:
        raise ApiError(ErrorCode.NOT_FOUND)
    return entry


def on_the_wire(value: ListFieldValue) -> object:
    """The value as JSON holds it, in a request's hash or a conflict: a pair as `{ en, cy }`."""
    return {"en": value.en, "cy": value.cy} if isinstance(value, LocalisedText) else value


def set_retired[Row: (Category, Organisation), Entry](  # noqa: PLR0913 - one keyword per part
    tenant: TenantContext,
    *,
    idempotency_key: UUID,
    kind: Literal["category", "organisation"],
    entry_id: UUID,
    find: Callable[[TenantListsRepository, UUID], Row | None],
    entry: Callable[[Row], Entry],
    retired: bool,
) -> Entry:
    """Retires the tenant's entry, or reinstates it, in a signed-off `'lists'` change set.

    It is retired, never deleted (ADR-015 Option 15): the roadmaps and items that have it keep
    it, and its name, key and abbreviation stay reserved. Neither move adds a row, so neither
    meets a cap (STY-244 D4). A replay answers the entry as it is now and never moves it again,
    even if another request has moved it back since. An entry already so is answered with
    nothing kept, not even the key, which a later retry then uses afresh.
    """
    request = {
        "op": f"{kind}.{'retire' if retired else 'reinstate'}",
        f"{kind}Id": str(entry_id),
    }
    with answering_conflicts(IDEMPOTENCY_CONFLICTS), tenant.open_session() as session:
        change_sets, opened = open_lists_change(
            session, tenant, idempotency_key=idempotency_key, request_hash=hash_of(request)
        )
        lists = TenantListsRepository(session, tenant.tenant_id)
        row = find(lists, entry_id)
        if row is None:
            raise ApiError(ErrorCode.NOT_FOUND)
        current = entry(row)
        if opened.is_replay:
            return current
        if (row.retired_at is not None) is retired:
            session.rollback()
            return current
        lists.set_retired(row, retired=retired)
        moved = entry(row)
        change_sets.sign_off(opened.change_set_id)
        session.commit()
        return moved
