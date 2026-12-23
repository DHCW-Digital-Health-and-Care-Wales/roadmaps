"""Console script `roadmaps-remove-identity`: takes away one way someone signs in.

It imports only the standard library until `launch` has checked where it runs.
"""

import sys
from collections.abc import MutableMapping, Sequence
from typing import Final

from roadmaps_api.platform.launch import PERSON, REASON, Option, launch

OPTIONS: Final = (
    *PERSON,
    Option("--provider", "the one to remove: google, entra or local_mock"),
    REASON,
)


def main(argv: Sequence[str] | None = None, environ: MutableMapping[str, str] | None = None) -> int:
    started = launch(
        "remove-identity",
        "Remove one way a person signs in. For their last one, run roadmaps-disable-person.",
        OPTIONS,
        argv,
        environ,
    )
    from roadmaps_api.platform.people import (  # noqa: PLC0415 - third-party code from here on
        CHANGE_REQUIRES,
        remove_identity,
    )
    from roadmaps_api.platform.runner import run  # noqa: PLC0415 - as above

    return run(started, remove_identity, requires=CHANGE_REQUIRES)


if __name__ == "__main__":  # pragma: no cover - console script entrypoint
    sys.exit(main())
