"""Console scripts for the four commands about one person (STY-259).

`roadmaps-lookup-person`, `roadmaps-disable-person`, `roadmaps-enable-person` and
`roadmaps-remove-identity`. It imports only the standard library until `launch` has checked
where it runs.
"""

from collections.abc import MutableMapping, Sequence

from roadmaps_api.platform.launch import PERSON, REASON, Option, launch


def lookup_person(
    argv: Sequence[str] | None = None, environ: MutableMapping[str, str] | None = None
) -> int:
    return _run(
        "lookup-person",
        "Look up a person's sign-in identities and memberships of every tenant.",
        (*PERSON, REASON),
        argv,
        environ,
    )


def disable_person(
    argv: Sequence[str] | None = None, environ: MutableMapping[str, str] | None = None
) -> int:
    return _run(
        "disable-person",
        "Disable a person in every tenant, ending their sessions and open invitations.",
        (*PERSON, REASON),
        argv,
        environ,
    )


def enable_person(
    argv: Sequence[str] | None = None, environ: MutableMapping[str, str] | None = None
) -> int:
    return _run(
        "enable-person",
        "Enable a disabled person. Their ended sessions and invitations stay ended.",
        (*PERSON, REASON),
        argv,
        environ,
    )


def remove_identity(
    argv: Sequence[str] | None = None, environ: MutableMapping[str, str] | None = None
) -> int:
    provider = Option(
        "--provider", "the one to remove: google, entra, or local_mock on a developer's machine"
    )
    return _run(
        "remove-identity",
        "Remove one way a person signs in. For their last one, run roadmaps-disable-person.",
        (*PERSON, provider, REASON),
        argv,
        environ,
    )


def _run(
    command: str,
    description: str,
    options: Sequence[Option],
    argv: Sequence[str] | None,
    environ: MutableMapping[str, str] | None,
) -> int:
    started = launch(command, description, options, argv, environ)
    from roadmaps_api.platform.people import (  # noqa: PLC0415 - third-party code from here on
        COMMANDS,
    )
    from roadmaps_api.platform.runner import run  # noqa: PLC0415 - as above

    work, requires = COMMANDS[command]
    return run(started, work, requires=requires)
