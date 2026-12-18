"""STY-185 S1, S2 (D3, D4, D8): `PublishRoadmapRequest` and `UnpublishRoadmapRequest` wire models.

The wire models alone, with no app or database: `PublishRoadmapRequest` requires `snapshotId`
(UUID) and nullable `expectedPublishedSnapshotId` (`UUID | None`, no default) with optional
bounded `note` (`wire.ChangeSetNote`); `UnpublishRoadmapRequest` accepts `{}` or optional
bounded `note`; both inherit `ApiRequestModel` (`extra="forbid"`, camelCase aliases alone).
HTTP 415/422 non-reflection and non-logging live in `tests/integration/test_publish_roadmap.py`.
"""

from typing import Any, Final
from uuid import UUID

import pytest
from pydantic import ValidationError

from roadmaps_api.models import NOTE_MAX_LENGTH
from roadmaps_api.routes.roadmaps import PublishRoadmapRequest, UnpublishRoadmapRequest

SNAPSHOT_ID: Final = "01950000-0000-7000-8000-000000000071"
EXPECTED_ID: Final = "01950000-0000-7000-8000-000000000072"
type PublicationRequestModel = type[PublishRoadmapRequest | UnpublishRoadmapRequest]
BASE_BODIES: Final[dict[PublicationRequestModel, dict[str, Any]]] = {
    PublishRoadmapRequest: {
        "snapshotId": SNAPSHOT_ID,
        "expectedPublishedSnapshotId": None,
    },
    UnpublishRoadmapRequest: {},
}


def _refusals(
    model: PublicationRequestModel, body: dict[str, Any]
) -> list[tuple[tuple[str | int, ...], str]]:
    with pytest.raises(ValidationError) as refused:
        model.model_validate(body)
    return [(tuple(error["loc"]), error["type"]) for error in refused.value.errors()]


@pytest.mark.parametrize(
    ("expected_id", "parsed_expected"),
    [
        (None, None),
        (EXPECTED_ID, UUID(EXPECTED_ID)),
    ],
    ids=["expect unpublished", "expect pinned snapshot"],
)
def test_publish_request_requires_snapshot_id_and_nullable_precondition(
    expected_id: str | None, parsed_expected: UUID | None
) -> None:
    parsed = PublishRoadmapRequest.model_validate(
        {"snapshotId": SNAPSHOT_ID, "expectedPublishedSnapshotId": expected_id}
    )

    assert parsed.snapshot_id == UUID(SNAPSHOT_ID)
    assert parsed.expected_published_snapshot_id == parsed_expected
    assert parsed.note is None


@pytest.mark.parametrize(
    ("body", "expected"),
    [
        ({}, [(("snapshotId",), "missing"), (("expectedPublishedSnapshotId",), "missing")]),
        ({"snapshotId": SNAPSHOT_ID}, [(("expectedPublishedSnapshotId",), "missing")]),
        ({"expectedPublishedSnapshotId": None}, [(("snapshotId",), "missing")]),
        (
            {"snapshotId": None, "expectedPublishedSnapshotId": None},
            [(("snapshotId",), "uuid_type")],
        ),
        (
            {"snapshotId": "not-a-uuid", "expectedPublishedSnapshotId": None},
            [(("snapshotId",), "uuid_parsing")],
        ),
        (
            {"snapshotId": SNAPSHOT_ID, "expectedPublishedSnapshotId": "not-a-uuid"},
            [(("expectedPublishedSnapshotId",), "uuid_parsing")],
        ),
        (
            {"snapshot_id": SNAPSHOT_ID, "expected_published_snapshot_id": None},
            [
                (("snapshotId",), "missing"),
                (("expectedPublishedSnapshotId",), "missing"),
                (("snapshot_id",), "extra_forbidden"),
                (("expected_published_snapshot_id",), "extra_forbidden"),
            ],
        ),
        (
            {"snapshotId": SNAPSHOT_ID, "expectedPublishedSnapshotId": None, "extra": True},
            [(("extra",), "extra_forbidden")],
        ),
    ],
    ids=[
        "empty object",
        "missing expectedPublishedSnapshotId",
        "missing snapshotId",
        "null snapshotId",
        "malformed snapshotId",
        "malformed expectedPublishedSnapshotId",
        "snake_case keys refused",
        "unknown key refused",
    ],
)
def test_publish_request_refuses_missing_malformed_or_extra_fields(
    body: dict[str, Any], expected: list[tuple[tuple[str | int, ...], str]]
) -> None:
    assert _refusals(PublishRoadmapRequest, body) == expected


def test_unpublish_request_refuses_unknown_keys() -> None:
    assert _refusals(UnpublishRoadmapRequest, {"extra": 1}) == [(("extra",), "extra_forbidden")]


@pytest.mark.parametrize(
    "model",
    [PublishRoadmapRequest, UnpublishRoadmapRequest],
    ids=["publish", "unpublish"],
)
@pytest.mark.parametrize(
    ("fields", "expected"),
    [
        ({}, None),
        ({"note": None}, None),
        ({"note": "a"}, "a"),
        (
            {"note": "  \t\u00a0\u3000Reviewed for public release\nLine 2\u2003  "},
            "Reviewed for public release\nLine 2",
        ),
        ({"note": "n" * NOTE_MAX_LENGTH}, "n" * NOTE_MAX_LENGTH),
        ({"note": "\U0001d400" * NOTE_MAX_LENGTH}, "\U0001d400" * NOTE_MAX_LENGTH),
    ],
    ids=[
        "omitted",
        "null",
        "one code point",
        "ecmascript whitespace trimmed, inner line break kept",
        "max length",
        "max length astral code points",
    ],
)
def test_both_publication_requests_accept_and_normalise_optional_note(
    model: PublicationRequestModel, fields: dict[str, Any], expected: str | None
) -> None:
    parsed = model.model_validate({**BASE_BODIES[model], **fields})

    assert parsed.note == expected


@pytest.mark.parametrize(
    "model",
    [PublishRoadmapRequest, UnpublishRoadmapRequest],
    ids=["publish", "unpublish"],
)
@pytest.mark.parametrize(
    ("note", "error_type"),
    [
        ("", "too_short"),
        (" \t\n\v\f\r\u00a0\u3000\ufeff ", "too_short"),
        ("n" * (NOTE_MAX_LENGTH + 1), "too_long"),
        ("\U0001d400" * (NOTE_MAX_LENGTH + 1), "too_long"),
        ("Publish\u0000note", "text_not_storable"),
        ("Publish\ud800", "text_not_storable"),
        ("\udfffPublish", "text_not_storable"),
        (123, "string_type"),
    ],
    ids=[
        "empty",
        "ecmascript whitespace only",
        "one past max length",
        "one past max length astral",
        "nul character",
        "unpaired high surrogate",
        "unpaired low surrogate",
        "non-string",
    ],
)
def test_both_publication_requests_refuse_invalid_note(
    model: PublicationRequestModel,
    note: Any,  # noqa: ANN401 - invalid wire inputs
    error_type: str,
) -> None:
    assert _refusals(model, {**BASE_BODIES[model], "note": note}) == [(("note",), error_type)]
