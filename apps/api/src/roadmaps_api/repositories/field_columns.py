"""The columns a save's field writes set, for the roadmap and item repositories (STY-147).

Each field maps to its English column, and to the Welsh column a cleared English field
clears with it (STY-147 D4), as ORM attributes, so `ty` fails on a column renamed.
"""

from collections.abc import Iterable, Mapping
from typing import Any, Protocol

from sqlalchemy.orm import InstrumentedAttribute

from roadmaps_api.roadmap_merge import FieldValue

type FieldColumns[Field: str] = Mapping[
    Field, tuple[InstrumentedAttribute[Any], InstrumentedAttribute[Any] | None]
]


class FieldWrite[Field: str](Protocol):
    """A field the merge writes, the roadmap's or an item's."""

    @property
    def field(self) -> Field: ...

    @property
    def value(self) -> FieldValue: ...

    @property
    def clears_welsh(self) -> bool: ...


def columns_written[Field: str](
    writes: Iterable[FieldWrite[Field]], columns: FieldColumns[Field]
) -> dict[str, Any]:
    """Each column the writes set, by name: a cleared optional English field's Welsh too."""
    values: dict[str, Any] = {}
    for write in writes:
        english, welsh = columns[write.field]
        values[english.key] = write.value
        if write.clears_welsh and welsh is not None:
            values[welsh.key] = None
    return values
