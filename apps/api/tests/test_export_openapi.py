"""`pnpm api:openapi` exports both contracts offline, and its check fails on drift.

The editor's document comes from editor mode, the public read's from public mode, with
the Open Government Licence (STY-161 S6).
"""

import json
import os
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from tools import export_openapi
from tools.export_openapi import Document

LICENCE_URL = "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"
PUBLIC_READ = "/api/v1/public/{tenantSlug}/roadmaps"


@pytest.fixture
def no_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in [name for name in os.environ if name.startswith("ROADMAPS_")]:
        monkeypatch.delenv(name)


def in_directory(directory: Path) -> tuple[Document, ...]:
    """The documents the export writes, each written into `directory` instead."""
    return tuple(
        document._replace(path=directory / document.path.name)
        for document in export_openapi.DOCUMENTS
    )


def exported(directory: Path) -> tuple[dict[str, Any], dict[str, Any]]:
    """The editor's and the public read's documents, as the export writes them."""
    directory.mkdir(exist_ok=True)
    documents = in_directory(directory)
    assert export_openapi.main([], documents) == 0
    editor, public = (document.path.read_text(encoding="utf-8") for document in documents)
    assert editor.endswith("}\n")
    assert public.endswith("}\n")
    return json.loads(editor), json.loads(public)


@pytest.mark.usefixtures("no_settings")
def test_the_export_needs_no_setting_and_reads_none(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    unset = exported(tmp_path / "unset")
    monkeypatch.setenv("ROADMAPS_ENV", "local")
    monkeypatch.setenv("ROADMAPS_SERVE_MODE", "public")
    monkeypatch.setenv("ROADMAPS_DATABASE_URL", "not a URL")
    monkeypatch.setenv("ROADMAPS_ALLOWED_HOSTS", "*")

    assert exported(tmp_path / "local") == unset
    assert [document.path.name for document in export_openapi.DOCUMENTS] == [
        "openapi.json",
        "openapi-public.json",
    ]
    for document in export_openapi.DOCUMENTS:
        assert document.settings.environment == "production"


def test_the_editor_s_document_holds_no_public_read_and_the_public_one_nothing_else(
    tmp_path: Path,
) -> None:
    editor, public = exported(tmp_path)

    assert editor["info"]["title"] == "DHCW Roadmaps API"
    assert "license" not in editor["info"]
    assert not [path for path in editor["paths"] if path.startswith("/api/v1/public/")]
    assert public["info"]["title"] == "DHCW Roadmaps public API"
    assert public["info"]["license"] == {"name": "Open Government Licence v3.0", "url": LICENCE_URL}
    assert list(public["paths"]) == [PUBLIC_READ]
    assert list(public["paths"][PUBLIC_READ]) == ["get"]


@pytest.mark.usefixtures("no_settings")
def test_the_check_passes_the_committed_documents(capsys: pytest.CaptureFixture[str]) -> None:
    assert export_openapi.main(["--check"]) == 0
    assert capsys.readouterr().out == ""


def add_a_route(document: dict[str, Any]) -> None:
    document["paths"]["/api/v1/planted"] = {"get": {"responses": {}}}


def drop_an_error_code(document: dict[str, Any]) -> None:
    document["components"]["schemas"]["ErrorCode"]["enum"].pop()


def add_an_error_code(document: dict[str, Any]) -> None:
    document["components"]["schemas"]["ErrorCode"]["enum"].append("planted.code")


DIVERGENCES: dict[str, Callable[[dict[str, Any]], None]] = {
    "a route the code does not have": add_a_route,
    "an error code missing from the document": drop_an_error_code,
    "an error code the code does not have": add_an_error_code,
}


@pytest.mark.parametrize("diverging", [0, 1], ids=["the editor's", "the public read's"])
@pytest.mark.parametrize("diverge", DIVERGENCES.values(), ids=DIVERGENCES)
def test_the_check_fails_either_document_that_diverges(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    diverge: Callable[[dict[str, Any]], None],
    diverging: int,
) -> None:
    exported(tmp_path)
    documents = in_directory(tmp_path)
    path = documents[diverging].path
    document = json.loads(path.read_text(encoding="utf-8"))
    diverge(document)
    path.write_text(export_openapi.serialise(document), encoding="utf-8")
    committed = path.read_text(encoding="utf-8")

    assert export_openapi.main(["--check"], documents) == 1
    report = capsys.readouterr().out
    assert str(path) in report
    assert str(documents[1 - diverging].path) not in report
    assert "pnpm api:contract" in report
    assert path.read_text(encoding="utf-8") == committed


def test_an_unknown_argument_writes_nothing(tmp_path: Path) -> None:
    documents = in_directory(tmp_path)

    assert export_openapi.main(["--chek"], documents) == 2
    assert not [document for document in documents if document.path.exists()]


def test_the_check_fails_a_missing_document(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    exported(tmp_path)
    documents = in_directory(tmp_path)
    documents[1].path.unlink()

    assert export_openapi.main(["--check"], documents) == 1
    assert "pnpm api:contract" in capsys.readouterr().out
    assert not documents[1].path.exists()
