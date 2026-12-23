"""Console script `roadmaps-enable-person`: undoes `roadmaps-disable-person`.

It imports only the standard library until `launch` has checked where it runs.
"""

import sys
from collections.abc import MutableMapping, Sequence
from typing import Final

from roadmaps_api.platform.launch import PERSON, REASON, launch

OPTIONS: Final = (*PERSON, REASON)


def main(argv: Sequence[str] | None = None, environ: MutableMapping[str, str] | None = None) -> int:
    started = launch(
        "enable-person",
        "Enable a disabled person. Their ended sessions and invitations stay ended.",
        OPTIONS,
        argv,
        environ,
    )
    from roadmaps_api.platform.people import (  # noqa: PLC0415 - third-party code from here on
        CHANGE_REQUIRES,
        enable_person,
    )
    from roadmaps_api.platform.runner import run  # noqa: PLC0415 - as above

    return run(started, enable_person, requires=CHANGE_REQUIRES)


if __name__ == "__main__":  # pragma: no cover - console script entrypoint
    sys.exit(main())
