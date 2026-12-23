"""Console script `roadmaps-lookup-person`: who someone is, and where they are a member.

It imports only the standard library until `launch` has checked where it runs.
"""

import sys
from collections.abc import MutableMapping, Sequence
from typing import Final

from roadmaps_api.platform.launch import PERSON, REASON, launch

OPTIONS: Final = (*PERSON, REASON)


def main(argv: Sequence[str] | None = None, environ: MutableMapping[str, str] | None = None) -> int:
    started = launch(
        "lookup-person",
        "Look up a person's sign-in identities and memberships of every tenant.",
        OPTIONS,
        argv,
        environ,
    )
    from roadmaps_api.platform.people import (  # noqa: PLC0415 - third-party code from here on
        LOOKUP_REQUIRES,
        lookup_person,
    )
    from roadmaps_api.platform.runner import run  # noqa: PLC0415 - as above

    return run(started, lookup_person, requires=LOOKUP_REQUIRES)


if __name__ == "__main__":  # pragma: no cover - console script entrypoint
    sys.exit(main())
