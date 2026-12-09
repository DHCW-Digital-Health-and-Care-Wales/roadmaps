"""STY-164 S1: the live sheet's bounded HTTPS reader and the directory reader's path rule.

No test reaches the network: the HTTP reader runs over a fake opener, and the redirect
rule through urllib's own redirect handling over a fake HTTPS handler.
"""

import io
import itertools
import os
import threading
import time
import urllib.error
import urllib.request
import urllib.response
from email.message import Message
from pathlib import Path

import pytest

from roadmaps_api.sheets_import.failures import ReadFailure, SourceError
from roadmaps_api.sheets_import.sources import (
    MAX_REDIRECTS,
    DirectorySource,
    Limits,
    SheetSource,
    https_opener,
    is_allowed_url,
    is_valid_sheet_id,
    tab_url,
)
from tests.sheets_import.support import CSV, SHEET_ID, Clock, FakeOpener, FakeResponse


@pytest.mark.parametrize(
    ("sheet_id", "valid"),
    [
        (SHEET_ID, True),
        ("a" * 10, True),
        ("a" * 128, True),
        ("a" * 9, False),
        ("a" * 129, False),
        ("abc/../defgh", False),
        ("abcdefghij?x=1", False),
        ("abcdefghij\n", False),
    ],
)
def test_a_sheet_id_is_10_to_128_url_safe_characters(sheet_id: str, *, valid: bool) -> None:
    assert is_valid_sheet_id(sheet_id) is valid


@pytest.mark.parametrize(
    ("url", "allowed"),
    [
        ("https://docs.google.com/spreadsheets/d/x/gviz/tq", True),
        ("https://DOCS.Google.COM/x", True),
        ("https://docs.google.com:443/x", True),
        ("https://doc-0s-1c-sheets.googleusercontent.com/export", True),
        ("http://docs.google.com/x", False),
        ("ftp://docs.google.com/x", False),
        ("https://docs.google.com:8443/x", False),
        ("https://docs.google.com:0/x", False),
        ("https://docs.google.com:99999/x", False),
        ("https://user@docs.google.com/x", False),
        ("https://user:pass@docs.google.com/x", False),
        ("https://docs.google.com@evil.example/x", False),
        ("https://docs.google.com./x", False),
        ("https://docs.google.com.evil.example/x", False),
        ("https://evilgoogleusercontent.com/x", False),
        ("https://googleusercontent.com/x", False),
        ("https://.googleusercontent.com/x", False),
        ("https://a..googleusercontent.com/x", False),
        ("https://x.googleusercontent.com./x", False),
        ("https://x.googleusercontent.com.evil.example/x", False),
        ("https://142.250.180.14/x", False),
        ("https://[2a00:1450::200e]/x", False),
        ("https://docs.google.com\\@evil.example/x", False),
        ("https://docs.google.com/x\r\nHost: evil", False),
        ("https:///x", False),
    ],
)
def test_only_https_to_an_allow_listed_google_host_on_443_is_fetched(
    url: str, *, allowed: bool
) -> None:
    assert is_allowed_url(url) is allowed


def test_a_tab_name_is_percent_encoded_as_one_query_value() -> None:
    base = f"https://docs.google.com/spreadsheets/d/{SHEET_ID}/gviz/tq?tqx=out:csv&headers=1"

    assert tab_url(SHEET_ID, None) == base
    assert tab_url(SHEET_ID, "Ŵ&a=b #/?") == f"{base}&sheet=%C5%B4%26a%3Db%20%23%2F%3F"


def test_each_tab_is_fetched_with_its_own_timeout_within_the_run_s_deadline() -> None:
    opener = FakeOpener(FakeResponse(), FakeResponse(b"Title\nA\n"))
    limits = Limits(request_timeout_seconds=30, deadline_seconds=100)
    source = SheetSource(SHEET_ID, limits=limits, opener=opener, clock=Clock(0, 0, 1, 1, 1, 80))

    assert source.read_index().rows == (("Sheet", "Enabled"), ("ProductA", "Yes"))
    assert source.read_tab("Product A") is not None
    assert opener.calls == [(tab_url(SHEET_ID, None), 30), (tab_url(SHEET_ID, "Product A"), 20)]


def test_a_run_past_its_deadline_fails_before_while_and_after_reading() -> None:
    limits = Limits(deadline_seconds=10)
    before = SheetSource(SHEET_ID, limits=limits, opener=FakeOpener(), clock=Clock(0, 10))
    with pytest.raises(SourceError) as raised:
        before.read_index()
    assert raised.value.failure is ReadFailure.FETCH_DEADLINE

    # Clock readings: the run's start, the request, then before each receive and after.
    for readings in ((0, 1, 2, 11), (0, 1, 2, 3, 11)):
        response = FakeResponse()
        late = SheetSource(
            SHEET_ID, limits=limits, opener=FakeOpener(response), clock=Clock(*readings)
        )
        with pytest.raises(SourceError) as raised:
            late.read_tab("ProductA")
        assert (raised.value.failure, raised.value.tab) == (
            ReadFailure.FETCH_DEADLINE,
            "ProductA",
        )
        assert response.closed


def test_a_tab_past_its_byte_cap_fails_as_it_streams_without_reading_the_rest() -> None:
    response = FakeResponse(b"x" * 1000)
    source = SheetSource(SHEET_ID, limits=Limits(max_tab_bytes=100), opener=FakeOpener(response))

    with pytest.raises(SourceError) as raised:
        source.read_index()

    assert raised.value.failure is ReadFailure.FETCH_TOO_LARGE
    assert response.reads == [101]
    assert response.closed


@pytest.mark.parametrize(
    ("length", "failure"),
    [("9" * 5000, ReadFailure.FETCH_TOO_LARGE), ("\u00b2", None), ("-1", None)],
    ids=["thousands-of-digits", "superscript-digit", "negative"],
)
def test_a_content_length_past_the_cap_fails_and_one_not_a_number_is_ignored(
    length: str, failure: ReadFailure | None
) -> None:
    source = SheetSource(
        SHEET_ID, opener=FakeOpener(FakeResponse(extra={"Content-Length": length}))
    )

    if failure is None:
        assert len(source.read_index().rows) == 2
    else:
        with pytest.raises(SourceError) as raised:
            source.read_index()
        assert raised.value.failure is failure


@pytest.mark.parametrize(
    ("framing", "failure"),
    [
        ({"Content-Length": str(len(CSV))}, None),
        ({"Content-Length": "100"}, ReadFailure.FETCH_INCOMPLETE),
        ({}, ReadFailure.FETCH_INCOMPLETE),
        (
            {"Transfer-Encoding": "gzip, chunked", "Content-Length": "100"},
            ReadFailure.FETCH_INCOMPLETE,
        ),
    ],
    ids=["whole", "cut-short", "no-length", "not-only-chunked"],
)
def test_an_answer_not_chunked_must_be_as_long_as_its_content_length(
    framing: dict[str, str], failure: ReadFailure | None
) -> None:
    source = SheetSource(SHEET_ID, opener=FakeOpener(FakeResponse(framing=framing)))

    if failure is None:
        assert len(source.read_index().rows) == 2
    else:
        with pytest.raises(SourceError) as raised:
            source.read_index()
        assert raised.value.failure is failure


def test_a_request_still_running_at_the_deadline_fails_without_waiting_for_it() -> None:
    released = threading.Event()

    class Stalled(FakeOpener):
        def open(self, request: urllib.request.Request, *, timeout: float) -> FakeResponse:
            released.wait(10)
            return super().open(request, timeout=timeout)

    source = SheetSource(
        SHEET_ID, limits=Limits(deadline_seconds=0.2), opener=Stalled(FakeResponse())
    )
    started = time.monotonic()
    try:
        with pytest.raises(SourceError) as raised:
            source.read_tab("ProductA")
    finally:
        released.set()

    assert (raised.value.failure, raised.value.tab) == (ReadFailure.FETCH_DEADLINE, "ProductA")
    assert time.monotonic() - started < 5


def test_a_tab_at_its_byte_cap_is_read_whole() -> None:
    source = SheetSource(
        SHEET_ID, limits=Limits(max_tab_bytes=len(CSV)), opener=FakeOpener(FakeResponse())
    )

    assert len(source.read_index().rows) == 2


@pytest.mark.parametrize(
    ("response", "failure"),
    [
        (FakeResponse(status=203), ReadFailure.FETCH_STATUS),
        (FakeResponse(content_type="text/html"), ReadFailure.FETCH_CONTENT_TYPE),
        (FakeResponse(url="https://evil.example/x"), ReadFailure.FETCH_REDIRECT_REFUSED),
        (FakeResponse(extra={"Content-Length": "101"}), ReadFailure.FETCH_TOO_LARGE),
        (urllib.error.URLError("refused"), ReadFailure.FETCH_FAILED),
        (TimeoutError(), ReadFailure.FETCH_FAILED),
        (SourceError(ReadFailure.FETCH_REDIRECT_REFUSED), ReadFailure.FETCH_REDIRECT_REFUSED),
    ],
    ids=[
        "status",
        "content-type",
        "final-url",
        "content-length",
        "url-error",
        "timeout",
        "redirect",
    ],
)
def test_an_answer_that_is_not_the_tab_s_csv_fails_naming_the_tab(
    response: FakeResponse | Exception, failure: ReadFailure
) -> None:
    source = SheetSource(SHEET_ID, limits=Limits(max_tab_bytes=100), opener=FakeOpener(response))

    with pytest.raises(SourceError) as raised:
        source.read_tab("ProductA")

    assert (raised.value.failure, raised.value.tab) == (failure, "ProductA")


def test_a_read_that_breaks_off_fails() -> None:
    class Broken(FakeResponse):
        def read1(self, _amt: int, /) -> bytes:
            raise ConnectionResetError

    with pytest.raises(SourceError) as raised:
        SheetSource(SHEET_ID, opener=FakeOpener(Broken())).read_index()

    assert raised.value.failure is ReadFailure.FETCH_FAILED


def test_a_run_reads_at_most_its_tab_cap_and_an_invalid_sheet_id_reads_none() -> None:
    source = SheetSource(SHEET_ID, limits=Limits(max_tabs=1), opener=FakeOpener(FakeResponse()))
    source.read_index()

    with pytest.raises(SourceError) as raised:
        source.read_tab("ProductA")
    assert raised.value.failure is ReadFailure.TOO_MANY_TABS

    with pytest.raises(SourceError) as raised:
        SheetSource("../etc", opener=FakeOpener())
    assert raised.value.failure is ReadFailure.SHEET_ID_INVALID


def test_the_index_and_a_tab_are_capped_in_rows() -> None:
    rows = b"Sheet\n" + b"A\n" * 3
    limits = Limits(max_index_rows=2, max_tab_rows=3)
    source = SheetSource(
        SHEET_ID, limits=limits, opener=FakeOpener(FakeResponse(rows), FakeResponse(rows))
    )

    with pytest.raises(SourceError) as raised:
        source.read_index()
    assert raised.value.failure is ReadFailure.CSV_TOO_MANY_ROWS
    tab = source.read_tab("ProductA")
    assert tab is not None
    assert len(tab.rows) == 4


class _Answer(urllib.response.addinfourl):
    msg = "answer"


class _Body(io.BytesIO):
    """A body that counts the bytes read from it."""

    taken = 0

    def read(self, size: int | None = -1, /) -> bytes:
        data = super().read(size)
        self.taken += len(data)
        return data


class FakeHttps(urllib.request.BaseHandler):
    """Answers HTTPS requests by URL, as Google would: a redirect or the tab's CSV.

    A redirect's body is a megabyte, as a hostile answer's might be.
    """

    def __init__(self, answers: dict[str, tuple[int, dict[str, str]]]) -> None:
        self._answers = answers
        self.requested: list[str] = []
        self.redirect_bodies: list[_Body] = []

    def https_open(self, request: urllib.request.Request) -> urllib.response.addinfourl:
        self.requested.append(request.full_url)
        status, values = self._answers[request.full_url]
        message = Message()
        for name, value in values.items():
            message[name] = value
        body = _Body(CSV if status == 200 else b"x" * 1_000_000)
        if status != 200:
            self.redirect_bodies.append(body)
        return _Answer(body, message, request.full_url, status)


def redirect(location: str, code: int = 302) -> tuple[int, dict[str, str]]:
    return code, {"Location": location}


CSV_ANSWER = (200, {"Content-Type": "text/csv"})
START = "https://docs.google.com/start"


def fetch(
    answers: dict[str, tuple[int, dict[str, str]]], monkeypatch: pytest.MonkeyPatch
) -> FakeHttps:
    for name in ("https_proxy", "HTTPS_PROXY", "all_proxy", "ALL_PROXY"):
        monkeypatch.delenv(name, raising=False)
    https = FakeHttps(answers)
    response = https_opener(https).open(urllib.request.Request(START), timeout=1)
    response.close()
    return https


@pytest.mark.parametrize("code", [301, 302, 303, 307, 308])
def test_a_redirect_within_google_is_followed_its_body_closed_unread(
    code: int, monkeypatch: pytest.MonkeyPatch
) -> None:
    content = "https://x.googleusercontent.com/csv"
    https = fetch(
        {
            START: redirect("/moved", code),
            "https://docs.google.com/moved": redirect(content, code),
            content: CSV_ANSWER,
        },
        monkeypatch,
    )

    assert https.requested == [START, "https://docs.google.com/moved", content]
    assert [(body.taken, body.closed) for body in https.redirect_bodies] == [(0, True)] * 2


@pytest.mark.parametrize(
    "location",
    [
        "http://docs.google.com/csv",
        "https://evil.example/csv",
        "https://evilgoogleusercontent.com/csv",
        "https://docs.google.com.evil.example/csv",
        "https://user@docs.google.com/csv",
        "https://docs.google.com:8443/csv",
        "//evil.example/csv",
    ],
)
def test_a_redirect_away_from_https_google_is_refused_before_it_is_followed(
    location: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    with pytest.raises(SourceError) as raised:
        fetch({START: redirect(location)}, monkeypatch)

    assert raised.value.failure is ReadFailure.FETCH_REDIRECT_REFUSED


def test_at_most_five_redirects_are_followed(monkeypatch: pytest.MonkeyPatch) -> None:
    hops = [f"https://docs.google.com/hop{hop}" for hop in range(MAX_REDIRECTS + 1)]
    chain = {START: redirect(hops[0])} | {
        hop: redirect(after) for hop, after in itertools.pairwise(hops)
    }
    five = fetch(chain | {hops[MAX_REDIRECTS - 1]: CSV_ANSWER}, monkeypatch)
    assert len(five.requested) == MAX_REDIRECTS + 1

    with pytest.raises(SourceError) as raised:
        fetch(chain | {hops[MAX_REDIRECTS]: CSV_ANSWER}, monkeypatch)
    assert raised.value.failure is ReadFailure.FETCH_TOO_MANY_REDIRECTS


def test_the_opener_speaks_no_scheme_but_https(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("http_proxy", "ftp_proxy", "all_proxy"):
        monkeypatch.setenv(name, "https://proxy.example:3128")
    opener = https_opener(FakeHttps({}))
    for url in ("http://docs.google.com/x", "file:///etc/passwd", "data:text/csv,a"):
        with pytest.raises(urllib.error.URLError):
            opener.open(urllib.request.Request(url), timeout=1)  # noqa: S310 - refused


def write(directory: Path, name: str, data: bytes = CSV) -> Path:
    path = directory / name
    path.write_bytes(data)
    return path


def test_a_directory_is_read_by_tab_and_a_missing_tab_is_none(tmp_path: Path) -> None:
    write(tmp_path, "Roadmaps.csv")
    write(tmp_path, "Product Ŵ.csv", b"Title\nA\n")
    source = DirectorySource(tmp_path)

    assert source.read_index().rows[1] == ("ProductA", "Yes")
    assert source.read_tab("Product Ŵ") is not None
    assert source.read_tab("Missing") is None
    assert source.read_tab("\uff41" * 100) is None  # A name too long for any file system


@pytest.mark.parametrize(
    "name",
    [
        "../Roadmaps",
        "sub/Roadmaps",
        "sub\\Roadmaps",
        "/etc/passwd",
        ".hidden",
        "..",
        "a\x00b",
        "a\nb",
        "",
    ],
)
def test_a_tab_name_that_is_not_one_plain_file_name_is_refused(tmp_path: Path, name: str) -> None:
    with pytest.raises(SourceError) as raised:
        DirectorySource(tmp_path).read_tab(name)

    assert raised.value.failure is ReadFailure.INPUT_DIR_PATH_REFUSED


def test_a_tab_whose_real_path_leaves_the_directory_is_refused(tmp_path: Path) -> None:
    inside = tmp_path / "input"
    inside.mkdir()
    secret = write(tmp_path, "secret.csv")
    (inside / "Escape.csv").symlink_to(secret)
    (inside / "Folder.csv").mkdir()
    (inside / "Self.csv").symlink_to(inside)
    write(inside, "Real.csv")
    (inside / "Alias.csv").symlink_to(inside / "Real.csv")
    source = DirectorySource(inside)

    for name in ("Escape", "Folder", "Self"):
        with pytest.raises(SourceError) as raised:
            source.read_tab(name)
        assert (raised.value.failure, raised.value.tab) == (
            ReadFailure.INPUT_DIR_PATH_REFUSED,
            name,
        )
    assert source.read_tab("Alias") is not None


def test_a_directory_s_tabs_are_bounded_as_the_live_sheet_s(tmp_path: Path) -> None:
    write(tmp_path, "Big.csv", b"x" * 101)
    write(tmp_path, "Loop.csv")
    (tmp_path / "Loop.csv").unlink()
    (tmp_path / "Loop.csv").symlink_to(tmp_path / "Loop.csv")
    source = DirectorySource(tmp_path, limits=Limits(max_tab_bytes=100, max_tabs=2))

    with pytest.raises(SourceError) as raised:
        source.read_tab("Big")
    assert raised.value.failure is ReadFailure.INPUT_DIR_TOO_LARGE
    with pytest.raises(SourceError) as raised:
        source.read_tab("Loop")
    assert raised.value.failure is ReadFailure.INPUT_DIR_READ_FAILED
    with pytest.raises(SourceError) as raised:
        source.read_tab("Any")
    assert raised.value.failure is ReadFailure.TOO_MANY_TABS


@pytest.mark.skipif(os.geteuid() == 0, reason="root reads a file whatever its mode")
def test_an_unreadable_tab_fails(tmp_path: Path) -> None:
    write(tmp_path, "Locked.csv").chmod(0)

    with pytest.raises(SourceError) as raised:
        DirectorySource(tmp_path).read_tab("Locked")

    assert raised.value.failure is ReadFailure.INPUT_DIR_READ_FAILED


def test_a_directory_needs_to_exist_and_hold_the_index(tmp_path: Path) -> None:
    for directory in (tmp_path / "missing", write(tmp_path, "file.csv")):
        with pytest.raises(SourceError) as raised:
            DirectorySource(directory)
        assert raised.value.failure is ReadFailure.INPUT_DIR_MISSING

    with pytest.raises(SourceError) as raised:
        DirectorySource(tmp_path).read_index()
    assert raised.value.failure is ReadFailure.INPUT_DIR_NO_INDEX
