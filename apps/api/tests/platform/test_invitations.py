"""STY-263 S4: which arguments the two invitation commands refuse, by name alone."""

import pytest

from roadmaps_api.platform.invitations import invite_admin, revoke_invitation
from tests.platform.support import refused_names
from tests.support import PLANTED


def test_an_admin_is_invited_only_as_a_new_tenant_s_first_would_be() -> None:
    """`test_tenants.py` holds the shared rules' cases."""
    arguments = {
        "--tenant-slug": PLANTED,
        "--email": f"{PLANTED}@elsewhere.example",
        "--provider": "local_mock",
        "--reason": "",
    }
    assert refused_names(invite_admin, arguments, hosted=True, domains=("dhcw.example",)) == [
        "--tenant-slug",
        "--provider",
        "--reason",
    ]
    google = arguments | {"--provider": "google"}
    assert "--email" in refused_names(invite_admin, google, hosted=True, domains=("dhcw.example",))


CHOOSERS = ["--invitation-id", "--email"]
BAD_ARGUMENTS: dict[str, tuple[dict[str, str | None], list[str]]] = {
    "neither": ({}, CHOOSERS),
    "both": (
        {
            "--invitation-id": "01950000-0000-7000-8000-000000000001",
            "--email": "a@dhcw.example",
        },
        CHOOSERS,
    ),
    "out of form": (
        {"--tenant-slug": PLANTED, "--invitation-id": PLANTED, "--reason": ""},
        ["--tenant-slug", "--invitation-id", "--reason"],
    ),
    "no address": ({"--email": PLANTED}, ["--email"]),
    "an empty ID": ({"--invitation-id": ""}, ["--invitation-id"]),
}


@pytest.mark.parametrize(("changes", "names"), BAD_ARGUMENTS.values(), ids=BAD_ARGUMENTS)
def test_a_revocation_takes_one_invitation_or_one_email(
    changes: dict[str, str | None], names: list[str]
) -> None:
    left_out = dict.fromkeys(("--invitation-id", "--email", "--reason"))
    arguments = {"--tenant-slug": "dhcw", **left_out, **changes}
    assert refused_names(revoke_invitation, arguments) == names
