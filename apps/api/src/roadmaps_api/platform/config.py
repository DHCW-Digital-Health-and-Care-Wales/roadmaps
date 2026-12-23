"""A platform command's configuration: the mounted file, or a developer's environment.

Hosted, every command reads one JSON file, `launch.CONFIG_FILE`, a pinned version of a
secret that `RunJob` cannot override (STY-104 D8). Off Cloud Run, in `local` and `test`,
it reads `ROADMAPS_*` variables and refuses any other, and any of libpq's.
"""

import json
from collections.abc import Collection, Mapping
from dataclasses import dataclass, field
from typing import Final

from roadmaps_api.environment import ENV, Environment
from roadmaps_api.google_metadata import project_id
from roadmaps_api.platform import launch
from roadmaps_api.platform.launch import Launch
from roadmaps_api.settings import (
    EDITOR_ORIGIN,
    GOOGLE_ALLOWED_HD,
    PLATFORM_DATABASE_URL,
    DatabaseMode,
    admits_database_url,
    is_local_machine,
    parse_allowed_hd,
    parse_origin,
    refuse,
)

OUTPUT_SECRET_ID: Final = "platform-operator-output"  # noqa: S105 - a secret's name

# The file's keys, and the variable each is read from off Cloud Run, where nothing is
# delivered to a secret.
_VARIABLES: Final = {
    "database_url": PLATFORM_DATABASE_URL,
    "editor_origin": EDITOR_ORIGIN,
    "google_allowed_hd": GOOGLE_ALLOWED_HD,
}
_KEYS: Final = frozenset({*_VARIABLES, "operator_output_secret"})


@dataclass(frozen=True, kw_only=True)
class PlatformConfig:
    """What a command may use; a value left out, where the command allows it, is empty."""

    # Out of the repr, so it never reaches an error's text.
    database_url: str = field(repr=False)
    database_mode: DatabaseMode
    # Canonical `scheme://host[:port]`, which an invitation's link starts with.
    editor_origin: str
    google_allowed_hd: tuple[str, ...]
    # `projects/<this job's own>/secrets/platform-operator-output`, only when hosted.
    operator_output_secret: str
    # A developer's own machine, the one place a link is printed.
    prints_output: bool


def load_config(started: Launch, *, requires: Collection[str]) -> PlatformConfig:
    """The configuration, or logs the names of what is wrong and raises `SettingsError`.

    `requires` names the keys the command cannot run hosted without. Any other key
    present is checked too, since every command reads the one file.
    """
    values = _mounted() if started.hosted else _local(started.environ)
    mode = DatabaseMode.CLOUD_SQL_IAM if started.hosted else DatabaseMode.PASSWORD
    required = set(requires) if started.hosted else {"database_url", "editor_origin"}
    invalid = {key for key in required if key not in values}

    database_url = values.get("database_url", "")
    if "database_url" in values and not admits_database_url(database_url, mode):
        invalid.add("database_url")
    origin = parse_origin(values.get("editor_origin", ""))
    if "editor_origin" in values and (
        origin is None or (started.hosted and origin.scheme != "https")
    ):
        invalid.add("editor_origin")
    allowed_hd = parse_allowed_hd(values.get("google_allowed_hd", ""))
    if "google_allowed_hd" in values and allowed_hd is None:
        invalid.add("google_allowed_hd")
    if invalid:
        refuse(sorted(key if started.hosted else _VARIABLES[key] for key in invalid))

    output_secret = values.get("operator_output_secret", "")
    if output_secret and not is_own_output_secret(output_secret, project_id()):
        refuse(["operator_output_secret"])
    return PlatformConfig(
        database_url=database_url,
        database_mode=mode,
        editor_origin="" if origin is None else origin.canonical,
        google_allowed_hd=allowed_hd or (),
        operator_output_secret=output_secret,
        prints_output=not started.hosted
        and is_local_machine(Environment(started.environ[ENV]), on_cloud_run=False),
    )


def is_own_output_secret(name: str, project: str) -> bool:
    """Whether `name` is the one output secret, in the job's own project (D8)."""
    return name == f"projects/{project}/secrets/{OUTPUT_SECRET_ID}"


def _mounted() -> Mapping[str, str]:
    """The file's values: an object of known keys and strings, or it is refused whole."""
    try:
        values = json.loads(launch.CONFIG_FILE.read_bytes())
    except OSError, ValueError:
        values = None
    if (
        not isinstance(values, dict)
        or not values.keys() <= _KEYS
        or not all(isinstance(value, str) and value for value in values.values())
    ):
        refuse([str(launch.CONFIG_FILE)])
    return values


def _local(environ: Mapping[str, str]) -> Mapping[str, str]:
    known = {ENV, *_VARIABLES.values()}
    unexpected = sorted(
        name
        for name in environ
        if name.startswith("PG") or (name.startswith("ROADMAPS_") and name not in known)
    )
    if unexpected:
        refuse(unexpected)
    return {key: environ[name] for key, name in _VARIABLES.items() if name in environ}
