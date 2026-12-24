"""What every change to a tenant's list entry shares: its fields' bases, conflicts and target.

A `PATCH` of an entry gives each field it changes the value the editor showed (`base`) and
the one it becomes (`value`), a bilingual field as one `{ en, cy }` pair, so a change to
either language since conflicts with a change to the other (STY-242 D9). Apart from
`roadmap_merge.FieldChange`, whose values a scratch edits.
"""

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Category, Family, Organisation, Tag

# A list entry's field: English text or a colour, a flag, bilingual text, or none.
type ListFieldValue = str | bool | LocalisedText | None


@dataclass(frozen=True)
class ListFieldChange[T: ListFieldValue]:
    """One field's change: the value it was edited from, and the value it becomes."""

    base: T
    value: T


def canonical(change: ListFieldChange[Any] | None) -> dict[str, object] | None:
    """The change as its request's hash holds it; `None` for a field not given."""
    if change is None:
        return None
    return {"base": _on_the_wire(change.base), "value": _on_the_wire(change.value)}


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
        {"field": field, "current": _on_the_wire(current)}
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


def _on_the_wire(value: ListFieldValue) -> object:
    return {"en": value.en, "cy": value.cy} if isinstance(value, LocalisedText) else value
