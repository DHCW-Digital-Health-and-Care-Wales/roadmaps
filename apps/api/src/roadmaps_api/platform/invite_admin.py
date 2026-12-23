"""Console script `roadmaps-invite-admin`: a replacement Admin invitation to a tenant.

It imports only the standard library until `launch` has checked where it runs.
"""

import sys
from collections.abc import MutableMapping, Sequence
from typing import Final

from roadmaps_api.platform.launch import PROVIDER, REASON, Option, launch

OPTIONS: Final = (
    Option("--tenant-slug", "the tenant's address"),
    Option(
        "--email",
        "the Admin's email address, which must match the one they sign in with; a member"
        " of the tenant becomes an Admin",
    ),
    PROVIDER,
    REASON,
)


def main(argv: Sequence[str] | None = None, environ: MutableMapping[str, str] | None = None) -> int:
    started = launch("invite-admin", "Invite an Admin to a tenant.", OPTIONS, argv, environ)
    from roadmaps_api.platform.invitations import (  # noqa: PLC0415 - third-party code from here on
        ISSUING_REQUIRES,
        invite_admin,
    )
    from roadmaps_api.platform.runner import run  # noqa: PLC0415 - as above

    return run(started, invite_admin, requires=ISSUING_REQUIRES)


if __name__ == "__main__":  # pragma: no cover - console script entrypoint
    sys.exit(main())
