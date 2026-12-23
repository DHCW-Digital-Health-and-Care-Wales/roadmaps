"""What a log line holds of a database's answers, and of a probe against a database.

An exception's line tells one failure from another by codes and names, never a value the
database was sent; which environments write messages, and every line that needs no
database, are `tests/test_logs.py`'s.
"""

import json
import uuid
from collections.abc import Callable
from dataclasses import replace

import psycopg
import pytest
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError

from roadmaps_api.database import create_database_engine
from roadmaps_api.database_url import DatabaseMode
from tests.harness import PROBE_TABLE
from tests.support import (
    DOWN_DATABASE_URL,
    PLANTED,
    ConfigureLogging,
    Lines,
    log_failure,
    logged_lines,
    make_settings,
    serving,
)


def test_a_probe_that_succeeds_writes_no_access_line(lines: Lines, database_url: str) -> None:
    with serving(make_settings(database_url)) as client:
        assert client.get("/health").status_code == 200
        assert client.get("/ready").status_code == 200

    assert lines.read() == []


def test_the_engine_hides_sql_parameters(database_url: str) -> None:
    engine = create_database_engine(database_url, mode=DatabaseMode.PASSWORD)

    with engine.connect() as connection, pytest.raises(SQLAlchemyError) as raised:
        connection.execute(text("SELECT 1 / 0 WHERE :value = :value"), {"value": PLANTED})

    assert PLANTED not in str(raised.value)
    engine.dispose()


def connect(url: str) -> None:
    engine = create_database_engine(url, mode=DatabaseMode.PASSWORD)
    try:
        with engine.connect():
            pass
    finally:
        engine.dispose()


def refused(_url: str) -> None:
    connect(DOWN_DATABASE_URL)


def wrong_password(url: str) -> None:
    connect(make_url(url).set(password=PLANTED).render_as_string(hide_password=False))


def connect_timeout(_url: str) -> None:
    raise psycopg.errors.ConnectionTimeout


def cancelled_statement(url: str) -> None:
    engine = create_database_engine(url, mode=DatabaseMode.PASSWORD)
    try:
        with engine.connect() as connection:
            connection.execute(text("SET statement_timeout = '10ms'"))
            connection.execute(text("SELECT pg_sleep(1)"))
    finally:
        engine.dispose()


# Each failure, given the test database's URL, its type, the types it was raised from and
# its SQLSTATE.
FAILURES = {
    "a refused connection": (
        refused,
        ("sqlalchemy.exc.OperationalError", ["psycopg.OperationalError"], None),
    ),
    "a wrong password": (
        wrong_password,
        ("sqlalchemy.exc.OperationalError", ["psycopg.OperationalError"], None),
    ),
    "a connect timeout": (connect_timeout, ("psycopg.errors.ConnectionTimeout", [], None)),
    "a cancelled statement": (
        cancelled_statement,
        ("sqlalchemy.exc.OperationalError", ["psycopg.errors.QueryCanceled"], "57014"),
    ),
}


@pytest.mark.parametrize(("fail", "expected"), FAILURES.values(), ids=FAILURES)
def test_an_exception_s_line_tells_failures_apart_by_codes(
    lines: Lines,
    database_url: str,
    fail: Callable[[str], None],
    expected: tuple[str, list[str], str | None],
) -> None:
    log_failure(lambda: fail(database_url))

    [line] = lines.read()
    assert (line["exception_type"], line["exception_causes"], line.get("sqlstate")) == expected
    assert "constraint_name" not in line
    assert line["stack"]


def test_a_refused_connection_and_a_wrong_password_differ_only_in_a_local_log(
    configure_logging: ConfigureLogging, capsys: pytest.CaptureFixture[str], database_url: str
) -> None:
    # A developer's local API: which environments write messages is `tests/test_logs.py`'s.
    configure_logging(replace(make_settings(), writes_messages=True))

    log_failure(lambda: refused(database_url))
    log_failure(lambda: wrong_password(database_url))

    refusal, password = logged_lines(capsys)
    assert refusal["exception_causes"] == password["exception_causes"]
    assert refusal["exception_message"] != password["exception_message"]


def test_a_unique_violation_logs_its_sqlstate_and_constraint_never_the_value(
    configure_logging: ConfigureLogging, capsys: pytest.CaptureFixture[str], database_url: str
) -> None:
    # Rules that write no message, as test's and production's.
    configure_logging(make_settings())
    planted = str(uuid.uuid4())
    engine = create_database_engine(database_url, mode=DatabaseMode.PASSWORD)
    try:
        with engine.connect() as connection:
            connection.execute(
                text("SELECT set_config('app.tenant_id', :tenant, true)"),
                {"tenant": str(uuid.uuid4())},
            )
            insert = text(
                f"INSERT INTO {PROBE_TABLE} (id, tenant_id) "  # noqa: S608 - the harness's constant
                "VALUES (:id, NULLIF(current_setting('app.tenant_id'), '')::uuid)"
            )
            log_failure(lambda: [connection.execute(insert, {"id": planted}) for _ in range(2)])
            connection.rollback()
    finally:
        engine.dispose()

    captured = capsys.readouterr()
    [line] = [json.loads(text) for text in captured.out.splitlines()]
    assert line["exception_causes"] == ["psycopg.errors.UniqueViolation"]
    assert (line["sqlstate"], line["constraint_name"]) == ("23505", f"pk_{PROBE_TABLE}")
    assert planted not in captured.out + captured.err
