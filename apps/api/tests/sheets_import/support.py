"""Test doubles of the live sheet's HTTP answers, shared by the reader's and the CLI's tests."""

import io
import urllib.request
from collections.abc import Iterator
from http.client import HTTPMessage

SHEET_ID = "1wuk_pK1LpfLKmdbg6WsY_qKeBC5lcN4rlsjqkAxtflw"
CSV = b"Sheet,Enabled\nProductA,Yes\n"


def headers(**values: str) -> HTTPMessage:
    message = HTTPMessage()
    for name, value in values.items():
        message[name.replace("_", "-")] = value
    return message


class FakeResponse:
    """An answer as Google gives one: chunked unless `framing` says otherwise."""

    def __init__(  # noqa: PLR0913 - one keyword for each part of an answer
        self,
        body: bytes = CSV,
        *,
        status: int = 200,
        content_type: str = "text/csv; charset=utf-8",
        url: str = "https://docs.google.com/spreadsheets/d/x/gviz/tq",
        framing: dict[str, str] | None = None,
        extra: dict[str, str] | None = None,
    ) -> None:
        self.status = status
        self.headers = headers(
            Content_Type=content_type,
            **({"Transfer_Encoding": "chunked"} if framing is None else framing),
            **(extra or {}),
        )
        self._body = io.BytesIO(body)
        self._url = url
        self.reads: list[int] = []
        self.closed = False

    def read1(self, amt: int, /) -> bytes:
        self.reads.append(amt)
        return self._body.read(amt)

    def geturl(self) -> str:
        return self._url

    def close(self) -> None:
        self.closed = True


class FakeOpener:
    def __init__(self, *answers: FakeResponse | Exception) -> None:
        self._answers = list(answers)
        self.calls: list[tuple[str, float]] = []

    def open(self, request: urllib.request.Request, *, timeout: float) -> FakeResponse:
        self.calls.append((request.full_url, timeout))
        answer = self._answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer


class Clock:
    """Reads each of `readings` in turn, then the last one again."""

    def __init__(self, *readings: float) -> None:
        self._readings: Iterator[float] = iter(readings)
        self._last = 0.0

    def __call__(self) -> float:
        self._last = next(self._readings, self._last)
        return self._last
