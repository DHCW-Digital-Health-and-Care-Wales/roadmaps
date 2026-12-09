"""Why the sheet could not be read as a whole: the run stops, importing and reporting nothing.

A failure is a code with a fixed message, and the tab it happened on, never what was
read: a source is untrusted input, so neither its text nor an exception's reaches the
terminal (`STY-164` S1).
"""

from enum import StrEnum


class ReadFailure(StrEnum):
    SHEET_ID_INVALID = "sheet_id.invalid"
    FETCH_FAILED = "fetch.failed"
    FETCH_DEADLINE = "fetch.deadline"
    FETCH_STATUS = "fetch.status"
    FETCH_CONTENT_TYPE = "fetch.content_type"
    FETCH_TOO_LARGE = "fetch.too_large"
    FETCH_INCOMPLETE = "fetch.incomplete"
    FETCH_TOO_MANY_REDIRECTS = "fetch.too_many_redirects"
    FETCH_REDIRECT_REFUSED = "fetch.redirect_refused"
    TOO_MANY_TABS = "source.too_many_tabs"
    INPUT_DIR_MISSING = "input_dir.missing"
    INPUT_DIR_NO_INDEX = "input_dir.no_index"
    INPUT_DIR_PATH_REFUSED = "input_dir.path_refused"
    INPUT_DIR_READ_FAILED = "input_dir.read_failed"
    INPUT_DIR_TOO_LARGE = "input_dir.too_large"
    CSV_NOT_UTF8 = "csv.not_utf8"
    CSV_TOO_MANY_ROWS = "csv.too_many_rows"
    CSV_TOO_MANY_COLUMNS = "csv.too_many_columns"
    CSV_MALFORMED = "csv.malformed"
    INDEX_NO_SHEET_COLUMN = "index.no_sheet_column"


MESSAGES: dict[ReadFailure, str] = {
    ReadFailure.SHEET_ID_INVALID: "the sheet ID is not 10 to 128 letters, digits, - or _",
    ReadFailure.FETCH_FAILED: "the sheet could not be fetched; is it shared as "
    '"Anyone with the link can view"?',
    ReadFailure.FETCH_DEADLINE: "fetching the sheet took longer than the run allows",
    ReadFailure.FETCH_STATUS: "Google answered with a status other than 200",
    ReadFailure.FETCH_CONTENT_TYPE: "Google answered with something other than text/csv",
    ReadFailure.FETCH_TOO_LARGE: "a tab is larger than a tab may be",
    ReadFailure.FETCH_INCOMPLETE: "a tab's answer ended early, or gave no length to check it by",
    ReadFailure.FETCH_TOO_MANY_REDIRECTS: "Google redirected more times than allowed",
    ReadFailure.FETCH_REDIRECT_REFUSED: "a redirect led away from Google's allowed hosts; "
    'is the sheet shared as "Anyone with the link can view"?',
    ReadFailure.TOO_MANY_TABS: "the sheet names more tabs than a run reads",
    ReadFailure.INPUT_DIR_MISSING: "--input-dir is not a directory",
    ReadFailure.INPUT_DIR_NO_INDEX: "--input-dir has no Roadmaps.csv",
    ReadFailure.INPUT_DIR_PATH_REFUSED: "a tab's file is not a plain file inside --input-dir",
    ReadFailure.INPUT_DIR_READ_FAILED: "a tab's file could not be read",
    ReadFailure.INPUT_DIR_TOO_LARGE: "a tab's file is larger than a tab may be",
    ReadFailure.CSV_NOT_UTF8: "a tab is not UTF-8 text",
    ReadFailure.CSV_TOO_MANY_ROWS: "a tab has more rows than a tab may have",
    ReadFailure.CSV_TOO_MANY_COLUMNS: "a tab has more columns than a tab may have",
    ReadFailure.CSV_MALFORMED: "a tab is not well-formed CSV",
    ReadFailure.INDEX_NO_SHEET_COLUMN: "the roadmap index has no Sheet column",
}


class SourceError(Exception):
    """The sheet could not be read as a whole: no partial import, no quarantine."""

    def __init__(self, failure: ReadFailure, tab: str | None = None) -> None:
        super().__init__(failure.value)
        self.failure = failure
        self.tab = tab
