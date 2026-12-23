"""STY-104 S4, D5, D12, D13: which arguments `roadmaps-create-tenant` refuses, by name alone."""

from collections.abc import Mapping

import pytest

from roadmaps_api.platform.tenants import create_tenant
from tests.platform.support import refused_names
from tests.support import PLANTED

VALID: dict[str, str | None] = {
    "--tenant-slug": "dhcw",
    "--name-en": "Digital Health and Care Wales",
    "--name-cy": None,
    "--email": "first.admin@dhcw.example",
    "--provider": "google",
    "--reason": None,
}


def _refused(
    changes: Mapping[str, str | None], *, hosted: bool = False, domains: tuple[str, ...] = ()
) -> list[str]:
    return refused_names(create_tenant, {**VALID, **changes}, hosted=hosted, domains=domains)


BAD_ARGUMENTS: dict[str, tuple[dict[str, str | None], list[str]]] = {
    "out of form": (
        {
            "--tenant-slug": "DHCW",
            "--name-en": " ",
            "--name-cy": "a\nb",
            "--email": PLANTED,
            "--provider": PLANTED,
            "--reason": "",
        },
        ["--tenant-slug", "--name-en", "--name-cy", "--email", "--provider", "--reason"],
    ),
    "reserved, too long or unstorable": (
        {"--tenant-slug": "sign-in", "--name-en": "a" * 301, "--reason": "\udcff"},
        ["--tenant-slug", "--name-en", "--reason"],
    ),
    "too long a reason": ({"--reason": "a" * 1001}, ["--reason"]),
    "Entra": ({"--provider": "entra"}, ["--provider"]),
    "the mock's address off its domains": (
        {"--provider": "local_mock", "--email": "a@nhs.wales"},
        ["--email"],
    ),
}


@pytest.mark.parametrize(("changes", "names"), BAD_ARGUMENTS.values(), ids=BAD_ARGUMENTS)
def test_every_refused_argument_is_named(
    changes: Mapping[str, str | None], names: list[str]
) -> None:
    assert _refused(changes) == names


def test_a_job_invites_only_by_google_within_the_configured_domains() -> None:
    mock = {"--provider": "local_mock", "--email": "a@team.example"}
    assert _refused(mock, hosted=True, domains=("dhcw.example",)) == ["--provider"]
    subdomain = {"--email": "a@sub.dhcw.example"}
    assert _refused(subdomain, hosted=True, domains=("dhcw.example",)) == ["--email"]
    # A command that forgot to require the domains admits nobody, never anybody.
    assert _refused({}, hosted=True) == ["--email"]
    # Off Cloud Run they are optional, and hold once set.
    assert _refused(subdomain, domains=("dhcw.example",)) == ["--email"]
