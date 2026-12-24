"""STY-128 S3, STY-132 S1-S2, STY-141 S3: a write's unique violation is answered by its constraint.

Each table entry against a real violation naming that constraint, raised on a table of
the test's own that the transaction rolls back: two writers racing on one key reach the
change sets' key index, and an id another tenant holds reaches the primary key. The
routes' own wiring is `test_create_roadmap.py`'s, `test_family_writes.py`'s and
`test_publish_roadmap.py`'s.
"""

import psycopg
import pytest
from sqlalchemy.exc import IntegrityError

from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.services.families import FAMILY_CONFLICTS
from roadmaps_api.services.organisations import ORGANISATION_CONFLICTS
from roadmaps_api.services.roadmaps import ROADMAP_CONFLICTS
from roadmaps_api.services.unique_violations import (
    IDEMPOTENCY_CONFLICTS,
    ConflictCodes,
    Refusal,
    answering_conflicts,
    unique_violation_refusal,
)


def _violation(worker_admin: psycopg.Connection, constraint: str) -> IntegrityError:
    with worker_admin.transaction(force_rollback=True):
        worker_admin.execute(
            f'CREATE TEMPORARY TABLE race (value int CONSTRAINT "{constraint}" UNIQUE)'.encode()
        )
        with pytest.raises(psycopg.errors.UniqueViolation) as violation:
            worker_admin.execute(b"INSERT INTO race VALUES (1), (1)")
    return IntegrityError("INSERT", {}, violation.value)


@pytest.mark.parametrize(
    ("codes", "constraint", "expected"),
    [
        (
            IDEMPOTENCY_CONFLICTS,
            "uq_change_sets_tenant_id_idempotency_key",
            ErrorCode.IDEMPOTENCY_CONFLICT,
        ),
        (IDEMPOTENCY_CONFLICTS, "uq_publications_tenant_id_roadmap_id_active", None),
        (ROADMAP_CONFLICTS, "uq_roadmaps_tenant_id_slug", ErrorCode.ROADMAP_SHORT_NAME_TAKEN),
        (ROADMAP_CONFLICTS, "pk_roadmaps", ErrorCode.IDEMPOTENCY_CONFLICT),
        (ROADMAP_CONFLICTS, "uq_roadmap_assignments_tenant_id_roadmap_id_person_id_active", None),
        (FAMILY_CONFLICTS, "uq_families_tenant_id_name_en_key", ErrorCode.FAMILY_NAME_TAKEN),
        (FAMILY_CONFLICTS, "pk_families", ErrorCode.IDEMPOTENCY_CONFLICT),
        (FAMILY_CONFLICTS, "uq_families_tenant_id_id", ErrorCode.IDEMPOTENCY_CONFLICT),
        (FAMILY_CONFLICTS, "uq_categories_tenant_id_name_en_key", None),
        (
            ORGANISATION_CONFLICTS,
            "uq_organisations_tenant_id_name_en_key",
            ErrorCode.ORGANISATION_NAME_TAKEN,
        ),
        (ORGANISATION_CONFLICTS, "pk_organisations", ErrorCode.IDEMPOTENCY_CONFLICT),
        (ORGANISATION_CONFLICTS, "uq_organisations_tenant_id_id", ErrorCode.IDEMPOTENCY_CONFLICT),
        (ORGANISATION_CONFLICTS, "uq_organisations_tenant_id_key", None),
    ],
)
def test_a_unique_violation_is_classified_by_its_constraint_name(
    worker_admin: psycopg.Connection,
    codes: ConflictCodes,
    constraint: str,
    expected: ErrorCode | None,
) -> None:
    refusal = unique_violation_refusal(_violation(worker_admin, constraint), codes)

    assert refusal == (None if expected is None else Refusal(expected))


@pytest.mark.parametrize("codes", [ROADMAP_CONFLICTS, FAMILY_CONFLICTS, ORGANISATION_CONFLICTS])
def test_each_write_s_table_answers_a_reused_key_as_every_write_does(codes: ConflictCodes) -> None:
    assert codes.items() >= IDEMPOTENCY_CONFLICTS.items()


@pytest.mark.parametrize(
    ("error", "expected"),
    [
        (
            psycopg.errors.UniqueViolation("raised with no constraint"),
            ErrorCode.IDEMPOTENCY_CONFLICT,
        ),
        (psycopg.errors.CheckViolation("not a unique violation"), None),
    ],
)
def test_a_violation_naming_no_constraint_is_a_reused_key(
    error: psycopg.Error, expected: ErrorCode | None
) -> None:
    assert unique_violation_refusal(IntegrityError("SELECT", {}, error), IDEMPOTENCY_CONFLICTS) == (
        None if expected is None else Refusal(expected)
    )


def test_a_classified_violation_is_refused_with_its_code_and_any_other_re_raised(
    worker_admin: psycopg.Connection,
) -> None:
    taken = _violation(worker_admin, "uq_families_tenant_id_name_en_key")
    unknown = _violation(worker_admin, "uq_categories_tenant_id_name_en_key")

    with pytest.raises(ApiError) as refused, answering_conflicts(FAMILY_CONFLICTS):
        raise taken
    with pytest.raises(IntegrityError) as raised, answering_conflicts(FAMILY_CONFLICTS):
        raise unknown

    assert (refused.value.code, refused.value.params, refused.value.__cause__) == (
        ErrorCode.FAMILY_NAME_TAKEN,
        {},
        None,
    )
    assert raised.value is unknown


@pytest.mark.parametrize("language", ["en", "cy"])
def test_an_abbreviation_in_use_is_refused_naming_its_language(
    worker_admin: psycopg.Connection, language: str
) -> None:
    taken = _violation(worker_admin, f"uq_organisations_tenant_id_abbreviation_{language}_key")

    with pytest.raises(ApiError) as refused, answering_conflicts(ORGANISATION_CONFLICTS):
        raise taken

    assert (refused.value.code, refused.value.params) == (
        ErrorCode.ORGANISATION_ABBREVIATION_TAKEN,
        {"language": language},
    )
