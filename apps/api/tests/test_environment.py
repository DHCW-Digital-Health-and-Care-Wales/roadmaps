"""The run a job's records name: Cloud Run's execution, or fresh (STY-165 S4, STY-104 D12)."""

from uuid import UUID

import pytest

from roadmaps_api.environment import CLOUD_RUN_EXECUTION, CLOUD_RUN_JOB, run_id
from roadmaps_api.models import ACTOR_REF_MAX_LENGTH
from roadmaps_api.sheets_import.writer import ACTOR_REF_PREFIX

JOB = {CLOUD_RUN_JOB: "a-job"}


def test_a_run_outside_cloud_run_takes_a_fresh_uuidv7() -> None:
    # An execution name a shell inherited is no run of its own.
    first, second = (run_id({CLOUD_RUN_EXECUTION: "inherited"}) for _ in range(2))

    assert UUID(first).version == 7
    assert first != second


def test_a_cloud_run_job_s_run_is_its_execution() -> None:
    assert run_id(JOB | {CLOUD_RUN_EXECUTION: "roadmaps-import-sheets-x7k2p"}) == (
        "roadmaps-import-sheets-x7k2p"
    )


@pytest.mark.parametrize(
    "execution",
    ["", "Roadmaps-Import", "-leading", "trailing-", "a" * 64, "job\nforged: line", "job\x1b[2J"],
)
def test_an_execution_name_cloud_run_never_gives_is_refused(execution: str) -> None:
    with pytest.raises(ValueError, match=CLOUD_RUN_EXECUTION):
        run_id(JOB | {CLOUD_RUN_EXECUTION: execution})


def test_the_longest_run_fits_a_change_set_s_actor_reference() -> None:
    assert (
        len(ACTOR_REF_PREFIX + run_id(JOB | {CLOUD_RUN_EXECUTION: "a" * 63}))
        <= ACTOR_REF_MAX_LENGTH
    )


def test_a_cloud_run_job_without_an_execution_is_refused() -> None:
    with pytest.raises(ValueError, match=CLOUD_RUN_EXECUTION):
        run_id(JOB)
