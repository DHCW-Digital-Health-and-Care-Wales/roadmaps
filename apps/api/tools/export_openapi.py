"""Writes the API's OpenAPI documents, or checks them (`--check`).

`apps/api/openapi.json` is the editor's contract, from editor mode, and
`apps/api/openapi-public.json` the public read's, from public mode (ADR-017 _STY-157
amendments_). Each package of schemas is generated from its committed file
(`pnpm api:contract`), and CI fails when either differs from the code. Each app is built
from one constant `Settings`, under production's rules and never from the environment, so
the files are the same on every machine; building them connects to no database.
`pnpm api:openapi` and `pnpm api:openapi:check` run it from `apps/api`.
"""

import json
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any, Final, NamedTuple

from roadmaps_api.app import create_app
from roadmaps_api.settings import EditorSettings, Environment, PublicSettings, Settings

API_DIR: Final = Path(__file__).parent.parent
# Nothing connects to the database or answers a host, so both are placeholders.
DATABASE_URL: Final = "postgresql+psycopg://openapi@database.invalid/openapi"
HOSTS: Final = ("openapi.invalid",)


class Document(NamedTuple):
    """A committed OpenAPI document and the settings of the app it is built from."""

    path: Path
    settings: Settings


DOCUMENTS: Final = (
    Document(
        API_DIR / "openapi.json",
        EditorSettings(
            environment=Environment.PRODUCTION,
            database_url=DATABASE_URL,
            allowed_hosts=HOSTS,
            editor_origin="https://openapi.invalid",
        ),
    ),
    Document(
        API_DIR / "openapi-public.json",
        PublicSettings(
            environment=Environment.PRODUCTION, database_url=DATABASE_URL, allowed_hosts=HOSTS
        ),
    ),
)


def serialise(document: dict[str, Any]) -> str:
    return json.dumps(document, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def main(argv: list[str], documents: Sequence[Document] = DOCUMENTS) -> int:
    if argv not in ([], ["--check"]):
        print("usage: python -m tools.export_openapi [--check]")  # noqa: T201 - the report
        return 2
    current = [
        (document.path, serialise(create_app(document.settings).openapi()))
        for document in documents
    ]
    if argv == []:
        for path, text in current:
            path.write_text(text, encoding="utf-8")
        return 0
    drifted = [
        path
        for path, text in current
        if not (path.is_file() and path.read_text(encoding="utf-8") == text)
    ]
    for path in drifted:
        print(  # noqa: T201 - the check's report
            f"{path} differs from the API's OpenAPI document: run `pnpm api:contract` "
            "and commit what it writes."
        )
    return 1 if drifted else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
