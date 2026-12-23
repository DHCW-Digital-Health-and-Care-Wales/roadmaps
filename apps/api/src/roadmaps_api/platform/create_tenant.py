"""Console script `roadmaps-create-tenant`: a tenant and its first Admin's invitation.

It imports only the standard library until `launch` has checked where it runs.
"""

import sys
from collections.abc import MutableMapping, Sequence
from typing import Final

from roadmaps_api.platform.launch import PROVIDER, REASON, Option, launch

OPTIONS: Final = (
    Option("--tenant-slug", "the tenant's address: 2 to 63 of a-z, 0-9 and single inner hyphens"),
    Option("--name-en", "the tenant's English name"),
    Option("--name-cy", "the tenant's Welsh name", required=False),
    Option(
        "--email", "the first Admin's email address, which must match the one they sign in with"
    ),
    PROVIDER,
    REASON,
)


def main(argv: Sequence[str] | None = None, environ: MutableMapping[str, str] | None = None) -> int:
    started = launch(
        "create-tenant",
        "Create a tenant with its shipped roles and invite its first Admin.",
        OPTIONS,
        argv,
        environ,
    )
    from roadmaps_api.platform.invitations import (  # noqa: PLC0415 - third-party code from here on
        ISSUING_REQUIRES,
    )
    from roadmaps_api.platform.runner import run  # noqa: PLC0415 - as above
    from roadmaps_api.platform.tenants import create_tenant  # noqa: PLC0415 - as above

    return run(started, create_tenant, requires=ISSUING_REQUIRES)


if __name__ == "__main__":  # pragma: no cover - console script entrypoint
    sys.exit(main())
