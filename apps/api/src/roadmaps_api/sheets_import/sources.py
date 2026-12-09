"""Where the sheet's tabs come from: the live public sheet, or a directory of CSV exports.

Both are untrusted input at a trust boundary (`STY-164` S1). The live sheet is fetched over
HTTPS from Google's CSV export alone, through an opener that speaks HTTPS only and follows
at most `MAX_REDIRECTS` redirects, each to an allow-listed Google host, within a timeout per
request, a deadline for the whole run and a byte cap per tab, read as it streams. The
deadline is checked before each request and each receive, and once a tab is read, so a run
ends at most one request timeout past it. An `https_proxy` in the environment is used as a
CONNECT tunnel, the certificate still verified against Google's host. A directory is read
without any network call, and only a file whose real path stays inside it. A source fails
with a `SourceError` naming a reason code, never the data it read.
"""

import email.message
import re
import ssl
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from http.client import HTTPException, HTTPMessage
from pathlib import Path
from typing import IO, Final, Protocol
from urllib.parse import quote, urlsplit

from roadmaps_api.sheets_import.failures import ReadFailure, SourceError
from roadmaps_api.sheets_import.worksheet import Worksheet, parse_csv

# The live DHCW roadmap sheet, the default of a `--dry-run` only (`STY-164` S1).
DEFAULT_SHEET_ID: Final = "1wuk_pK1LpfLKmdbg6WsY_qKeBC5lcN4rlsjqkAxtflw"
_SHEET_ID: Final = re.compile(r"[A-Za-z0-9_-]{10,128}")

# The index tab's name: the live sheet's first tab, whatever it is called, or
# `Roadmaps.csv` in a directory.
INDEX_TAB: Final = "Roadmaps"
FAMILIES_TAB: Final = "Families"
CATEGORIES_TAB: Final = "Categories"

MAX_REDIRECTS: Final = 5
_HOPS_ATTRIBUTE: Final = "roadmaps_import_redirect_hops"
_GOOGLE_DOCS_HOST: Final = "docs.google.com"
# A DNS name under `googleusercontent.com`, a label boundary before it.
_GOOGLE_CONTENT_HOST: Final = re.compile(
    r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+googleusercontent\.com"
)
_CONTROL_OR_SPACE: Final = re.compile(r"[\x00-\x20\x7f]")
_CHUNK_BYTES: Final = 64 * 1024
# Leading digits of a `Content-Length` read: any value this long is past every cap.
_LENGTH_DIGITS: Final = 18


@dataclass(frozen=True)
class Limits:
    """How much of the sheet a run reads at most, and for how long."""

    request_timeout_seconds: float = 30.0
    deadline_seconds: float = 600.0
    max_tab_bytes: int = 5 * 1024 * 1024
    # Every tab read: the index, `Families`, `Categories` and one per roadmap.
    max_tabs: int = 300
    # Rows below a header: the index's roadmaps, and a tab's items or list entries.
    max_index_rows: int = 290
    max_tab_rows: int = 5000


class Source(Protocol):
    def read_index(self) -> Worksheet: ...

    def read_tab(self, name: str) -> Worksheet | None:
        """The tab called `name`, or `None` when the source can tell it has none."""
        ...


def is_valid_sheet_id(sheet_id: str) -> bool:
    return _SHEET_ID.fullmatch(sheet_id) is not None


def is_allowed_url(url: str) -> bool:
    """Whether the import may fetch `url`: HTTPS on port 443 to an allow-listed Google host.

    No user information, no IP literal and no trailing dot; a host matches whole, or as
    a name under `googleusercontent.com` at a label boundary.
    """
    if _CONTROL_OR_SPACE.search(url):
        return False
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return False
    if parts.scheme != "https" or "@" in parts.netloc or port not in {None, 443}:
        return False
    host = parts.hostname or ""
    return host == _GOOGLE_DOCS_HOST or _GOOGLE_CONTENT_HOST.fullmatch(host) is not None


def tab_url(sheet_id: str, tab: str | None) -> str:
    """The CSV export of the tab called `tab`, or of the first tab when `None`."""
    url = f"https://{_GOOGLE_DOCS_HOST}/spreadsheets/d/{sheet_id}/gviz/tq?tqx=out:csv&headers=1"
    return url if tab is None else f"{url}&sheet={quote(tab, safe='')}"


class _Unread:
    """A redirect's body as urllib's redirect handling sees it: closed, never read.

    urllib drains a redirect's body whole before following it; this one reads as empty,
    so a redirect's body is never held, whatever its size (`STY-164` S1).
    """

    def __init__(self, fp: IO[bytes]) -> None:
        self._fp = fp

    def read(self, *_: object) -> bytes:
        return b""

    def close(self) -> None:
        self._fp.close()


class AllowListRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Follows a redirect only to an allowed URL, and at most `MAX_REDIRECTS` of them."""

    def http_error_302(
        self,
        req: urllib.request.Request,
        fp: IO[bytes],
        code: int,
        msg: str,
        headers: HTTPMessage,
    ) -> object:
        unread = _Unread(fp)
        try:
            # urllib reads and closes the body alone; `_Unread` is all of `IO` it uses.
            return super().http_error_302(req, unread, code, msg, headers)  # ty: ignore[invalid-argument-type]
        finally:
            unread.close()

    http_error_301 = http_error_303 = http_error_307 = http_error_308 = http_error_302

    def redirect_request(  # noqa: PLR0913, PLR0917 - the base class's signature
        self,
        req: urllib.request.Request,
        fp: IO[bytes],
        code: int,
        msg: str,
        headers: HTTPMessage,
        newurl: str,
    ) -> urllib.request.Request | None:
        hops = int(getattr(req, _HOPS_ATTRIBUTE, 0)) + 1
        refusal = (
            ReadFailure.FETCH_TOO_MANY_REDIRECTS
            if hops > MAX_REDIRECTS
            else None
            if is_allowed_url(newurl)
            else ReadFailure.FETCH_REDIRECT_REFUSED
        )
        if refusal is not None:
            fp.close()
            raise SourceError(refusal)
        redirected = super().redirect_request(req, fp, code, msg, headers, newurl)
        if redirected is not None:  # pragma: no branch - urllib's returns a request or raises
            setattr(redirected, _HOPS_ATTRIBUTE, hops)
        return redirected


class HttpResponse(Protocol):
    @property
    def status(self) -> int: ...

    @property
    def headers(self) -> email.message.Message: ...

    def read1(self, amt: int, /) -> bytes: ...

    def geturl(self) -> str: ...

    def close(self) -> None: ...


class Opener(Protocol):
    def open(self, request: urllib.request.Request, *, timeout: float) -> HttpResponse: ...


class _HttpsOpener:
    """An opener of HTTPS alone: no `http:`, `file:`, `ftp:` or `data:` handler."""

    def __init__(self, https: urllib.request.BaseHandler) -> None:
        self._director = urllib.request.OpenerDirector()
        for handler in (
            urllib.request.ProxyHandler(),
            urllib.request.UnknownHandler(),
            https,
            urllib.request.HTTPDefaultErrorHandler(),
            AllowListRedirectHandler(),
            urllib.request.HTTPErrorProcessor(),
        ):
            self._director.add_handler(handler)

    def open(self, request: urllib.request.Request, *, timeout: float) -> HttpResponse:
        return self._director.open(request, timeout=timeout)


def https_opener(https: urllib.request.BaseHandler | None = None) -> Opener:
    """The import's opener, over `https`, by default HTTPS with certificates verified."""
    return _HttpsOpener(https or urllib.request.HTTPSHandler(context=ssl.create_default_context()))


class _TabBudget:
    def __init__(self, max_tabs: int) -> None:
        self._left = max_tabs

    def spend(self, name: str) -> None:
        if self._left <= 0:
            raise SourceError(ReadFailure.TOO_MANY_TABS, name)
        self._left -= 1


class SheetSource:
    """The live public sheet, read tab by tab from Google's CSV export (`gviz`).

    An unknown tab name makes `gviz` answer the first tab, which the reader tells apart
    by its `Sheet` column; this source cannot tell it has no such tab itself.
    """

    def __init__(
        self,
        sheet_id: str,
        *,
        limits: Limits | None = None,
        opener: Opener | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if not is_valid_sheet_id(sheet_id):
            raise SourceError(ReadFailure.SHEET_ID_INVALID)
        self._sheet_id = sheet_id
        self._limits = limits or Limits()
        self._opener = opener or https_opener()
        self._clock = clock
        self._deadline = clock() + self._limits.deadline_seconds
        self._budget = _TabBudget(self._limits.max_tabs)

    def read_index(self) -> Worksheet:
        return self._fetch(INDEX_TAB, None, max_rows=self._limits.max_index_rows + 1)

    def read_tab(self, name: str) -> Worksheet | None:
        return self._fetch(name, name, max_rows=self._limits.max_tab_rows + 1)

    def _fetch(self, name: str, tab: str | None, *, max_rows: int) -> Worksheet:
        self._budget.spend(name)
        url = tab_url(self._sheet_id, tab)
        request = urllib.request.Request(  # noqa: S310 - HTTPS alone, its host allow-listed
            url, headers={"Accept": "text/csv", "User-Agent": "roadmaps-import-sheets"}
        )
        timeout = min(self._limits.request_timeout_seconds, self._remaining(name))
        try:
            response = self._opener.open(request, timeout=timeout)
        except SourceError as error:
            raise SourceError(error.failure, name) from None
        except urllib.error.URLError, HTTPException, OSError, ValueError:
            raise SourceError(ReadFailure.FETCH_FAILED, name) from None
        try:
            data = self._read_body(name, response)
        finally:
            response.close()
        return parse_csv(name, data, max_rows=max_rows)

    def _remaining(self, name: str) -> float:
        remaining = self._deadline - self._clock()
        if remaining <= 0:
            raise SourceError(ReadFailure.FETCH_DEADLINE, name)
        return remaining

    def _read_body(self, name: str, response: HttpResponse) -> bytes:
        cap = self._limits.max_tab_bytes
        if response.status != 200:  # noqa: PLR2004 - HTTP's OK
            raise SourceError(ReadFailure.FETCH_STATUS, name)
        if not is_allowed_url(response.geturl()):
            raise SourceError(ReadFailure.FETCH_REDIRECT_REFUSED, name)
        if response.headers.get_content_type() != "text/csv":
            raise SourceError(ReadFailure.FETCH_CONTENT_TYPE, name)
        declared = response.headers.get("Content-Length", "")
        if declared.isascii() and declared.isdigit() and int(declared[:_LENGTH_DIGITS]) > cap:
            raise SourceError(ReadFailure.FETCH_TOO_LARGE, name)
        chunks: list[bytes] = []
        total = 0
        try:
            while True:
                self._remaining(name)
                # One receive at a time, so the deadline is checked at least once a
                # request timeout however slowly the body arrives.
                chunk = response.read1(min(_CHUNK_BYTES, cap + 1 - total))
                if not chunk:
                    break
                total += len(chunk)
                if total > cap:
                    raise SourceError(ReadFailure.FETCH_TOO_LARGE, name)
                chunks.append(chunk)
        except HTTPException, OSError, ValueError:
            raise SourceError(ReadFailure.FETCH_FAILED, name) from None
        self._remaining(name)
        return b"".join(chunks)


def _is_safe_file_name(name: str) -> bool:
    """A tab name that is one plain file name: no separator, NUL, control or leading dot."""
    return (
        name != ""
        and not name.startswith(".")
        and not any(character in name for character in "/\\")
        and not any(ord(character) < 0x20 or ord(character) == 0x7F for character in name)  # noqa: PLR2004 - C0 controls and DEL
    )


class DirectorySource:
    """A directory of the sheet's tabs as CSV: `Roadmaps.csv`, then `<tab>.csv` for each tab.

    Reads nothing over the network, and only a regular file whose real path, symbolic
    links resolved, stays inside the directory.
    """

    def __init__(self, directory: Path, *, limits: Limits | None = None) -> None:
        try:
            root = directory.resolve(strict=True)
        except OSError, RuntimeError:
            raise SourceError(ReadFailure.INPUT_DIR_MISSING) from None
        if not root.is_dir():
            raise SourceError(ReadFailure.INPUT_DIR_MISSING)
        self._root = root
        self._limits = limits or Limits()
        self._budget = _TabBudget(self._limits.max_tabs)

    def read_index(self) -> Worksheet:
        worksheet = self._read(INDEX_TAB, max_rows=self._limits.max_index_rows + 1)
        if worksheet is None:
            raise SourceError(ReadFailure.INPUT_DIR_NO_INDEX)
        return worksheet

    def read_tab(self, name: str) -> Worksheet | None:
        return self._read(name, max_rows=self._limits.max_tab_rows + 1)

    def _read(self, name: str, *, max_rows: int) -> Worksheet | None:
        self._budget.spend(name)
        if not _is_safe_file_name(name):
            raise SourceError(ReadFailure.INPUT_DIR_PATH_REFUSED, name)
        try:
            path = (self._root / f"{name}.csv").resolve(strict=True)
        except FileNotFoundError:
            return None
        except OSError, RuntimeError:
            raise SourceError(ReadFailure.INPUT_DIR_READ_FAILED, name) from None
        if not path.is_relative_to(self._root) or path == self._root:
            raise SourceError(ReadFailure.INPUT_DIR_PATH_REFUSED, name)
        if not path.is_file():
            raise SourceError(ReadFailure.INPUT_DIR_PATH_REFUSED, name)
        cap = self._limits.max_tab_bytes
        try:
            with path.open("rb") as file:
                data = file.read(cap + 1)
        except OSError:
            raise SourceError(ReadFailure.INPUT_DIR_READ_FAILED, name) from None
        if len(data) > cap:
            raise SourceError(ReadFailure.INPUT_DIR_TOO_LARGE, name)
        return parse_csv(name, data, max_rows=max_rows)
