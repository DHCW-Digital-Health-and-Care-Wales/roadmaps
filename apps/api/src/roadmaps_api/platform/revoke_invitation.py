"""Console script `roadmaps-revoke-invitation`: ends a tenant's open invitations.

It imports only the standard library until `launch` has checked where it runs.
"""

import sys
from collections.abc import MutableMapping, Sequence
from typing import Final

from roadmaps_api.platform.launch import REASON, Option, launch

OPTIONS: Final = (
    Option("--tenant-slug", "the tenant's address"),
    Option("--invitation-id", "the one invitation to revoke: this or --email", required=False),
    Option(
        "--email", "revoke every open invitation to it: this or --invitation-id", required=False
    ),
    REASON,
)


def main(argv: Sequence[str] | None = None, environ: MutableMapping[str, str] | None = None) -> int:
    started = launch(
        "revoke-invitation",
        "Revoke a tenant's open invitations, whoever issued them.",
        OPTIONS,
        argv,
        environ,
    )
    from roadmaps_api.platform.invitations import (  # noqa: PLC0415 - third-party code from here on
        REVOKING_REQUIRES,
        revoke_invitation,
    )
    from roadmaps_api.platform.runner import run  # noqa: PLC0415 - as above

    return run(started, revoke_invitation, requires=REVOKING_REQUIRES)


if __name__ == "__main__":  # pragma: no cover - console script entrypoint
    sys.exit(main())
