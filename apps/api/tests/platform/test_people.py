"""STY-259 S5: which arguments the four person commands refuse, by name alone."""

from collections.abc import Callable

import pytest

from roadmaps_api.platform.people import (
    disable_person,
    enable_person,
    lookup_person,
    remove_identity,
)
from roadmaps_api.platform.runner import Job
from tests.platform.support import refused_names
from tests.support import PLANTED

PERSON_ID = "01950000-0000-7000-8000-000000000001"
CHOOSERS = ["--person-id", "--tenant-slug", "--email"]
MEMBER = {"--tenant-slug": "dhcw", "--email": "a@anywhere.example"}
BAD_ARGUMENTS: dict[str, tuple[dict[str, str | None], list[str]]] = {
    "nobody": ({}, CHOOSERS),
    "a tenant alone": ({"--tenant-slug": "dhcw"}, CHOOSERS),
    "an email alone": ({"--email": f"{PLANTED}@dhcw.example"}, CHOOSERS),
    "an ID and a member": ({"--person-id": PERSON_ID, **MEMBER}, CHOOSERS),
    "an ID and a tenant": ({"--person-id": PERSON_ID, "--tenant-slug": "dhcw"}, CHOOSERS),
    "a member out of form": (
        {"--tenant-slug": PLANTED, "--email": PLANTED, "--reason": ""},
        ["--tenant-slug", "--email", "--reason"],
    ),
    "an ID out of form": ({"--person-id": PLANTED}, ["--person-id"]),
    "an empty ID": ({"--person-id": ""}, ["--person-id"]),
}


@pytest.mark.parametrize("work", [lookup_person, disable_person, enable_person, remove_identity])
@pytest.mark.parametrize(("changes", "names"), BAD_ARGUMENTS.values(), ids=BAD_ARGUMENTS)
def test_a_command_takes_one_id_or_one_tenant_s_member(
    work: Callable[[Job], None], changes: dict[str, str | None], names: list[str]
) -> None:
    arguments = {**dict.fromkeys((*CHOOSERS, "--reason")), "--provider": "google", **changes}
    assert refused_names(work, arguments) == names


@pytest.mark.parametrize(("provider", "hosted"), [(PLANTED, False), ("local_mock", True)])
def test_an_identity_is_removed_only_by_a_provider_there_is(provider: str, *, hosted: bool) -> None:
    arguments = {
        **dict.fromkeys((*CHOOSERS, "--reason")),
        "--person-id": PERSON_ID,
        "--provider": provider,
    }
    assert refused_names(remove_identity, arguments, hosted=hosted) == ["--provider"]
