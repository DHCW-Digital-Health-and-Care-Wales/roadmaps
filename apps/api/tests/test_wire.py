"""JSON on the wire is camelCase, on requests and responses (ADR-017 _STY-092 amendments_)."""

from collections.abc import Awaitable, Callable, Iterator, Mapping
from typing import Annotated, Any

import pytest
from fastapi import FastAPI, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.testclient import TestClient
from pydantic import AliasChoices, AliasPath, ConfigDict, Field, ValidationError

from roadmaps_api.app import create_app
from roadmaps_api.authz import public
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.wire import (
    ApiRequestModel,
    ApiResponseModel,
    LocalisedTextResponse,
    localised,
    optional_localised,
)
from tests.support import PLANTED, SAME_ORIGIN_HEADERS, SAME_ORIGIN_JSON_HEADERS, make_settings


class Child(ApiRequestModel):
    item_name: str = "unnamed"
    item_count: int


class Search(ApiRequestModel):
    search_term: str
    page_size: int = 20


class Nested(ApiRequestModel):
    child_node: Child


class Found(ApiResponseModel):
    search_term: str
    page_size: int


class ChildFound(ApiResponseModel):
    item_name: str
    item_count: int


def wire_app() -> FastAPI:
    app = create_app(make_settings())

    @app.post("/test/search", dependencies=[public()])
    def search_body(body: Search) -> Found:
        return Found(search_term=body.search_term, page_size=body.page_size)

    @app.get("/test/search", dependencies=[public()])
    def search_query(query: Annotated[Search, Query()]) -> Found:
        return Found(search_term=query.search_term, page_size=query.page_size)

    @app.post("/test/nested", dependencies=[public()])
    def nested(body: Nested) -> ChildFound:
        child = body.child_node
        return ChildFound(item_name=child.item_name, item_count=child.item_count)

    return app


@pytest.fixture
def wire_client() -> Iterator[TestClient]:
    with TestClient(wire_app()) as client:
        yield client


# Each request, and the camelCase response it answers.
BOUND: dict[str, tuple[str, str, Any, dict[str, object]]] = {
    "a camelCase body": (
        "POST",
        "/test/search",
        {"searchTerm": "a", "pageSize": 5},
        {"searchTerm": "a", "pageSize": 5},
    ),
    "a camelCase query": (
        "GET",
        "/test/search?searchTerm=a&pageSize=5",
        None,
        {"searchTerm": "a", "pageSize": 5},
    ),
    "a camelCase nested model": (
        "POST",
        "/test/nested",
        {"childNode": {"itemName": "a", "itemCount": 1}},
        {"itemName": "a", "itemCount": 1},
    ),
}


@pytest.mark.parametrize(("method", "url", "body", "answer"), BOUND.values(), ids=BOUND)
def test_a_request_binds_camel_case_names_alone(
    wire_client: TestClient, method: str, url: str, body: object, answer: dict[str, object]
) -> None:
    response = wire_client.request(method, url, json=body, headers=SAME_ORIGIN_HEADERS)

    assert response.status_code == 200
    assert response.json() == answer


type Refusals = list[tuple[list[object], str]]

# Each request, and where it is refused: a required field missing at its camelCase alias,
# and a snake_case name, which its model does not declare, at the model that forbids it.
# `test_errors.py` holds what a 422's `loc` keeps of any other unknown key.
REFUSED: dict[str, tuple[str, str, Any, Refusals]] = {
    "a snake_case required field of a body": (
        "POST",
        "/test/search",
        {"search_term": "a"},
        [(["body", "searchTerm"], "missing"), (["body"], "extra_forbidden")],
    ),
    "a snake_case required field of a query": (
        "GET",
        "/test/search?search_term=a",
        None,
        [(["query", "searchTerm"], "missing"), (["query"], "extra_forbidden")],
    ),
    "a snake_case nested model": (
        "POST",
        "/test/nested",
        {"child_node": {"itemCount": 1}},
        [(["body", "childNode"], "missing"), (["body"], "extra_forbidden")],
    ),
    "a snake_case required field of a nested model": (
        "POST",
        "/test/nested",
        {"childNode": {"item_count": 1}},
        [
            (["body", "childNode", "itemCount"], "missing"),
            (["body", "childNode"], "extra_forbidden"),
        ],
    ),
    "a snake_case optional field of a body": (
        "POST",
        "/test/search",
        {"searchTerm": "a", "page_size": 5},
        [(["body"], "extra_forbidden")],
    ),
    "a snake_case optional field of a query": (
        "GET",
        "/test/search?searchTerm=a&page_size=5",
        None,
        [(["query"], "extra_forbidden")],
    ),
    "a snake_case optional field of a nested model": (
        "POST",
        "/test/nested",
        {"childNode": {"item_name": "a", "itemCount": 1}},
        [(["body", "childNode"], "extra_forbidden")],
    ),
}


@pytest.mark.parametrize(("method", "url", "body", "errors"), REFUSED.values(), ids=REFUSED)
def test_a_request_model_refuses_what_it_does_not_declare(
    wire_client: TestClient, method: str, url: str, body: object, errors: Refusals
) -> None:
    response = wire_client.request(method, url, json=body, headers=SAME_ORIGIN_HEADERS)

    assert response.status_code == 422
    assert response.json()["code"] == "request.invalid"
    assert response.json()["params"] == {
        "errors": [{"loc": loc, "type": error_type} for loc, error_type in errors]
    }


# Unknown keys: a request model validates all it declares and at most 26 it does not, one
# past the 25 errors a 422 lists, so a body packed with them costs no more than 26 do
# (CHO-094).


class Counted(ApiRequestModel):
    item_count: int
    child_node: Child | None = None


class Ignoring(ApiRequestModel):
    model_config = ConfigDict(extra="ignore")

    item_count: int


class Allowing(ApiRequestModel):
    model_config = ConfigDict(extra="allow")

    item_count: int


def undeclared(count: int) -> dict[str, int]:
    return {f"{PLANTED}{index}": 0 for index in range(count)}


type Located = list[tuple[tuple[str | int, ...], str]]


def extra_errors(count: int, *loc: str) -> Located:
    return [((*loc, f"{PLANTED}{index}"), "extra_forbidden") for index in range(count)]


# Each input, and every error validating it gives, in order.
UNDECLARED: dict[str, tuple[Mapping[str, object], Located]] = {
    "at the bound": ({"itemCount": 1, **undeclared(26)}, extra_errors(26)),
    "one past the bound": ({"itemCount": 1, **undeclared(27)}, extra_errors(26)),
    "a declared key after many unknown ones": (
        {**undeclared(10_000), "itemCount": PLANTED},
        [(("itemCount",), "int_parsing"), *extra_errors(26)],
    ),
    "a required key missing among many unknown ones": (
        undeclared(10_000),
        [(("itemCount",), "missing"), *extra_errors(26)],
    ),
    "a nested model's many unknown keys": (
        {"itemCount": 1, "childNode": {"itemCount": 1, **undeclared(10_000)}},
        extra_errors(26, "childNode"),
    ),
}


@pytest.mark.parametrize(("sent", "errors"), UNDECLARED.values(), ids=UNDECLARED)
def test_a_request_model_validates_a_bounded_number_of_unknown_keys(
    sent: Mapping[str, object], errors: Located
) -> None:
    with pytest.raises(ValidationError) as refusal:
        Counted.model_validate(sent)

    assert [(error["loc"], error["type"]) for error in refusal.value.errors()] == errors


# A model that does not forbid unknown keys, and how many it keeps of 10,000.
NOT_FORBIDDING: dict[str, tuple[type[ApiRequestModel], int | None]] = {
    "ignoring them": (Ignoring, None),
    "allowing them": (Allowing, 10_000),
}


@pytest.mark.parametrize(("model", "kept"), NOT_FORBIDDING.values(), ids=NOT_FORBIDDING)
def test_a_request_model_not_forbidding_unknown_keys_takes_any_number(
    model: type[ApiRequestModel], kept: int | None
) -> None:
    taken = model.model_validate({"itemCount": 1, **undeclared(10_000)})

    extra = taken.model_extra
    assert (None if extra is None else len(extra)) == kept


def test_a_request_model_refuses_what_is_not_an_object_with_model_type() -> None:
    with pytest.raises(ValidationError) as refusal:
        Counted.model_validate(list(range(10_000)))

    assert [(error["loc"], error["type"]) for error in refusal.value.errors()] == [
        ((), "model_type")
    ]


# A request model forbidding unknown keys reads each field by its one string alias, so
# the keys it declares are known before any are dropped (CHO-094): each of these is
# refused as it is defined.
def by_name() -> type[ApiRequestModel]:
    class ByName(ApiRequestModel):
        model_config = ConfigDict(validate_by_name=True)

        item_count: int

    return ByName


def by_choice_of_aliases() -> type[ApiRequestModel]:
    class ByChoices(ApiRequestModel):
        item_count: int = Field(validation_alias=AliasChoices("itemCount", "count"))

    return ByChoices


def by_path() -> type[ApiRequestModel]:
    class ByPath(ApiRequestModel):
        item_count: int = Field(validation_alias=AliasPath("item", "count"))

    return ByPath


UNREADABLE: dict[str, Callable[[], type[ApiRequestModel]]] = {
    "by name as well": by_name,
    "by a choice of aliases": by_choice_of_aliases,
    "by a path": by_path,
}


@pytest.mark.parametrize("define", UNREADABLE.values(), ids=UNREADABLE)
def test_a_request_model_forbidding_unknown_keys_reads_each_field_by_one_alias(
    define: Callable[[], type[ApiRequestModel]],
) -> None:
    with pytest.raises(TypeError, match="one string alias"):
        define()


def test_a_request_model_not_forbidding_unknown_keys_may_read_fields_otherwise() -> None:
    class Header(ApiRequestModel):
        model_config = ConfigDict(extra="ignore", validate_by_name=True)

        item_count: int = Field(validation_alias=AliasChoices("itemCount", "count"))

    assert Header.model_validate({"count": 1}).item_count == 1


def test_a_request_model_may_refer_to_one_defined_after_it() -> None:
    class Outer(ApiRequestModel):
        child_node: Later | None = None

    class Later(ApiRequestModel):
        item_count: int

    sent = {**undeclared(30), "childNode": {"itemCount": 1}}
    with pytest.raises(ValidationError) as refusal:
        Outer.model_validate(sent)

    assert [(error["loc"], error["type"]) for error in refusal.value.errors()] == extra_errors(26)


def test_signing_in_validates_a_bounded_number_of_unknown_keys() -> None:
    app = create_app(make_settings())
    raised: list[int] = []
    answer = app.exception_handlers[RequestValidationError]

    def count(request: Request, exc: Exception) -> Response | Awaitable[Response]:
        assert isinstance(exc, RequestValidationError)
        raised.append(len(exc.errors()))
        return answer(request, exc)

    app.add_exception_handler(RequestValidationError, count)
    # Unknown keys filling most of the body limit (1 MiB).
    body = {"provider": "google", **undeclared(30_000)}

    with TestClient(app) as client:
        response = client.post("/api/v1/auth/sign-in", json=body, headers=SAME_ORIGIN_JSON_HEADERS)

    assert raised == [26]
    assert response.status_code == 422
    assert response.json()["code"] == "request.invalid"
    assert response.json()["params"] == {
        "errors": [{"loc": ["body"], "type": "extra_forbidden"}] * 25,
        "truncated": True,
    }
    assert PLANTED not in response.text


BUILT: dict[str, Callable[[], Found]] = {
    "built by field name": lambda: Found(search_term="a", page_size=1),
    "read by alias": lambda: Found.model_validate({"searchTerm": "a", "pageSize": 1}),
}


@pytest.mark.parametrize("build", BUILT.values(), ids=BUILT)
def test_a_response_model_serialises_camel_case(build: Callable[[], Found]) -> None:
    found = build()

    assert found.search_term == "a"
    assert found.model_dump() == {"searchTerm": "a", "pageSize": 1}
    assert found.model_dump_json() == '{"searchTerm":"a","pageSize":1}'


# Each bilingual value a service holds, and the `{ en, cy }` object it puts on the wire.
LOCALISED: dict[str, tuple[LocalisedText, dict[str, str | None]]] = {
    "with Welsh": (
        LocalisedText(en="Single Record", cy="Cofnod Sengl"),
        {"en": "Single Record", "cy": "Cofnod Sengl"},
    ),
    "without Welsh": (
        LocalisedText(en="Single Record", cy=None),
        {"en": "Single Record", "cy": None},
    ),
}


@pytest.mark.parametrize(("text", "wire"), LOCALISED.values(), ids=LOCALISED)
def test_localised_text_maps_to_its_wire_object(
    text: LocalisedText, wire: dict[str, str | None]
) -> None:
    for response in (localised(text), optional_localised(text)):
        assert isinstance(response, LocalisedTextResponse)
        assert response.model_dump() == wire


def test_absent_localised_text_stays_absent_on_the_wire() -> None:
    assert optional_localised(None) is None
