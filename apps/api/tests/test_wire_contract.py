"""Every route keeps the API's contract (`apps/api/AGENTS.md`, _The contract_).

`tests/wire_contract.py` holds the checks; each is tried here on a throwaway app or model
that breaks it, and one that keeps it, before the API's own routes are held to them all.
"""

import dataclasses
from collections.abc import Callable, Mapping, Sequence
from typing import Annotated, Any, cast
from uuid import UUID

import pytest
from fastapi import Depends, FastAPI, Query
from fastapi.responses import RedirectResponse
from pydantic import (
    AfterValidator,
    BaseModel,
    FailFast,
    Field,
    Json,
    StringConstraints,
    create_model,
)

from roadmaps_api.app import create_app
from roadmaps_api.wire import ApiRequestModel, ApiResponseModel
from tests.support import make_settings
from tests.wire_contract import api_routes, collection_violations, route_violations

Key = Annotated[str, StringConstraints(max_length=10)]
Bound = Field(max_length=3)
type Ids = list[int]
type BoundIds = Annotated[list[int], Bound]


class Found(ApiResponseModel):
    name: str


class Plain(BaseModel):
    name: str


class HoldsPlain(ApiResponseModel):
    child: Plain


class Asked(ApiRequestModel):
    name: str


class AsksPlain(ApiRequestModel):
    child: Plain


class AsksUnbounded(ApiRequestModel):
    ids: list[int]


@dataclasses.dataclass
class Shape:
    name: str


def _probe(annotation: object) -> type[BaseModel]:
    return create_model("Probe", __base__=ApiRequestModel, value=(cast("Any", annotation), None))


def _same[T](value: T) -> T:
    return value


type MaybeIds = list[int] | None
type Ids = list[int]

# Each field a request model may not hold, and what the check finds wrong with it.
UNBOUNDED: dict[str, tuple[object, list[str]]] = {
    "a list without max_length": (list[int], ["Probe.value is a list without max_length"]),
    "a bare list": (
        list,
        [
            "Probe.value is a list without max_length",
            "Probe.value entry takes any value, which no bound holds",
        ],
    ),
    "a Sequence": (
        Annotated[Sequence[int], Bound],
        ["Probe.value is a Sequence, not a concrete list, dict, set, frozenset or tuple"],
    ),
    "a Mapping": (
        Annotated[Mapping[Key, int], Bound, FailFast()],
        ["Probe.value is a Mapping, not a concrete list, dict, set, frozenset or tuple"],
    ),
    "a dict without max_length": (
        Annotated[dict[Key, int], FailFast()],
        ["Probe.value is a dict without max_length"],
    ),
    "a dict without FailFast()": (
        Annotated[dict[Key, int], Bound],
        ["Probe.value is a dict without FailFast()"],
    ),
    "a dict whose str key has no max_length": (
        Annotated[dict[str, int], Bound, FailFast()],
        ["Probe.value has a str key without max_length"],
    ),
    "a list bounded only on a union with another type": (
        Annotated[list[int] | str, Bound],
        ["Probe.value is a list without max_length"],
    ),
    "any JSON": (Json, ["Probe.value takes any JSON, which no bound holds"]),
    "a list bounded after a validator": (
        Annotated[list[int], AfterValidator(_same), Bound],
        ["Probe.value is a list without max_length"],
    ),
    "a set bounded after a validator": (
        Annotated[set[int], FailFast(), AfterValidator(_same), Bound],
        ["Probe.value is a set without max_length"],
    ),
    "a list bounded outside its JSON": (
        Annotated[Json[list[int]], Bound],
        ["Probe.value is a list without max_length"],
    ),
    "a nullable list bounded outside its alias": (
        Annotated[MaybeIds, Bound],
        ["Probe.value is a list without max_length"],
    ),
    "a dict whose str key, in a union, has no max_length": (
        Annotated[dict[str | UUID, int], Bound, FailFast()],
        ["Probe.value has a str key without max_length"],
    ),
    "a dict whose key is unbounded": (
        Annotated[dict[tuple[int, ...], int], Bound, FailFast()],
        [
            "Probe.value key is a tuple without max_length",
            "Probe.value key is a tuple without FailFast()",
        ],
    ),
    "a dict whose value is unbounded": (
        Annotated[dict[Key, list[int]], Bound, FailFast()],
        ["Probe.value entry is a list without max_length"],
    ),
    "a set without FailFast()": (
        Annotated[set[int], Bound],
        ["Probe.value is a set without FailFast()"],
    ),
    "a frozenset without FailFast()": (
        Annotated[frozenset[int], Bound],
        ["Probe.value is a frozenset without FailFast()"],
    ),
    "a variadic tuple without FailFast()": (
        Annotated[tuple[int, ...], Bound],
        ["Probe.value is a tuple without FailFast()"],
    ),
    "a FailFast() turned off": (
        Annotated[set[int], Bound, FailFast(fail_fast=False)],
        ["Probe.value is a set without FailFast()"],
    ),
    "an unbounded list in a list": (
        Annotated[list[list[int]], Bound],
        ["Probe.value entry is a list without max_length"],
    ),
    "an unbounded list in a union": (
        list[int] | None,
        ["Probe.value is a list without max_length"],
    ),
    "an unbounded list behind a type alias": (Ids, ["Probe.value is a list without max_length"]),
    "a field of any value": (Any, ["Probe.value takes any value, which no bound holds"]),
    "a generic the check cannot read": (
        Callable[[], int],
        [
            (
                "Probe.value has a type the contract check cannot read: "
                "collections.abc.Callable[[], int]"
            )
        ],
    ),
}


@pytest.mark.parametrize(("annotation", "violations"), UNBOUNDED.values(), ids=UNBOUNDED)
def test_an_unbounded_request_collection_is_found(
    annotation: object, violations: list[str]
) -> None:
    assert collection_violations(_probe(annotation)) == violations


class Bounded(ApiRequestModel):
    """Every shape the bound rule admits."""

    names: Annotated[list[Annotated[str, Field(max_length=5)]], Bound]
    by_key: Annotated[dict[Key, Annotated[list[int], Bound]], Bound, FailFast()]
    by_id: Annotated[dict[UUID, int], Bound, FailFast()]
    by_either: Annotated[dict[Key | UUID, int], Bound, FailFast()]
    checked: Annotated[list[int], Bound, AfterValidator(_same)]
    aliased_list: Annotated[Ids, Bound]
    unique: Annotated[set[int], Bound, FailFast()]
    frozen: Annotated[frozenset[int], Bound, FailFast()]
    variadic: Annotated[tuple[int, ...], Bound, FailFast()]
    pair: tuple[int, Annotated[list[int], Bound]]
    nullable: Annotated[list[int] | None, Bound]
    aliased: BoundIds
    child: Asked | None
    text: str
    raw: bytes


def test_a_bounded_request_model_passes() -> None:
    assert collection_violations(Bounded) == []


def _route_on(register: Callable[[FastAPI], object]) -> list[str]:
    app = FastAPI()
    register(app)
    [route] = api_routes(app)
    return route_violations(route)


def _async_handler(app: FastAPI) -> None:
    @app.get("/probe")
    async def probe() -> Found:
        return Found(name="a")


def _response_model_alone(app: FastAPI) -> None:
    @app.get("/probe", response_model=Found)
    def probe():  # noqa: ANN202 - the breach under test
        return Found(name="a")


def _response_model_apart(app: FastAPI) -> None:
    @app.get("/probe", response_model=HoldsPlain)
    def probe() -> Found:
        return Found(name="a")


def _plain_response(app: FastAPI) -> None:
    @app.get("/probe")
    def probe() -> list[Plain] | None:
        return None


def _nested_plain_response(app: FastAPI) -> None:
    @app.get("/probe")
    def probe() -> HoldsPlain:
        return HoldsPlain(child=Plain(name="a"))


def _plain_body(app: FastAPI) -> None:
    @app.post("/probe")
    def probe(body: Plain) -> Found:
        return Found(name=body.name)


def _nested_plain_body(app: FastAPI) -> None:
    @app.post("/probe")
    def probe(body: AsksPlain) -> Found:
        return Found(name=body.child.name)


def _plain_query(app: FastAPI) -> None:
    @app.get("/probe")
    def probe(query: Annotated[Plain, Query()]) -> Found:
        return Found(name=query.name)


def _dataclass_body(app: FastAPI) -> None:
    @app.post("/probe")
    def probe(body: Shape) -> Found:
        return Found(name=body.name)


def _plain_dependency_body(app: FastAPI) -> None:
    def read(body: Plain) -> str:
        return body.name

    @app.post("/probe")
    def probe(name: Annotated[str, Depends(read)]) -> Found:
        return Found(name=name)


def _unbounded_body(app: FastAPI) -> None:
    @app.post("/probe")
    def probe(body: AsksUnbounded) -> Found:
        return Found(name=str(len(body.ids)))


def _unbounded_query_list(app: FastAPI) -> None:
    @app.get("/probe")
    def probe(ids: Annotated[list[str], Query()]) -> Found:
        return Found(name=str(len(ids)))


def _bare_collection_response(app: FastAPI) -> None:
    @app.get("/probe")
    def probe() -> dict:  # type: ignore[type-arg]  # the breach under test
        return {}


def _any_response(app: FastAPI) -> None:
    @app.get("/probe")
    def probe() -> dict[str, Any]:
        return {}


# Each route breaking the contract, and what the check finds wrong with it.
BROKEN: dict[str, tuple[Callable[[FastAPI], None], list[str]]] = {
    "an asynchronous handler": (
        _async_handler,
        ["GET /probe: its handler is asynchronous, not a plain def"],
    ),
    "a response_model= without a return annotation": (
        _response_model_alone,
        ["GET /probe: its handler declares no return annotation"],
    ),
    "a response_model= apart from the return annotation": (
        _response_model_apart,
        [
            (
                "GET /probe: it sets response_model=<class 'tests.test_wire_contract.HoldsPlain'>"
                " apart from its return annotation"
            )
        ],
    ),
    "a plain model in a response's union": (
        _plain_response,
        ["GET /probe: its response reaches Plain, not an ApiResponseModel"],
    ),
    "a plain model nested in a response model": (
        _nested_plain_response,
        ["GET /probe: its response reaches Plain, not an ApiResponseModel"],
    ),
    "a plain body model": (
        _plain_body,
        ["POST /probe: its request reaches Plain, not an ApiRequestModel"],
    ),
    "a plain model nested in a body model": (
        _nested_plain_body,
        ["POST /probe: its request reaches Plain, not an ApiRequestModel"],
    ),
    "a plain query model": (
        _plain_query,
        ["GET /probe: its request reaches Plain, not an ApiRequestModel"],
    ),
    "a dataclass body": (
        _dataclass_body,
        ["POST /probe: its request reaches Shape, not an ApiRequestModel"],
    ),
    "a plain body model in a dependency": (
        _plain_dependency_body,
        ["POST /probe: its request reaches Plain, not an ApiRequestModel"],
    ),
    "an unbounded list as a query parameter": (
        _unbounded_query_list,
        ["GET /probe: parameter ids is a list without max_length"],
    ),
    "a response of a bare collection": (
        _bare_collection_response,
        ["GET /probe: its response takes any value, which no bound holds"],
    ),
    "a response of any value": (
        _any_response,
        ["GET /probe: its response entry takes any value, which no bound holds"],
    ),
    "an unbounded collection in a body model": (
        _unbounded_body,
        ["POST /probe: AsksUnbounded.ids is a list without max_length"],
    ),
}


@pytest.mark.parametrize(("register", "violations"), BROKEN.values(), ids=BROKEN)
def test_a_route_breaking_the_contract_is_found(
    register: Callable[[FastAPI], None], violations: list[str]
) -> None:
    assert _route_on(register) == violations


def _model_route(app: FastAPI) -> None:
    @app.post("/probe")
    def probe(body: Bounded, query: Annotated[Asked, Query()]) -> Found:
        return Found(name=query.name + str(len(body.names)))


def _redirect_route(app: FastAPI) -> None:
    @app.get("/probe")
    def probe() -> RedirectResponse:
        return RedirectResponse("/")


def _empty_route(app: FastAPI) -> None:
    @app.delete("/probe", status_code=204)
    def probe() -> None:
        return None


def _plain_type_route(app: FastAPI) -> None:
    @app.get("/probe")
    def probe() -> dict[str, str]:
        return {"status": "ok"}


KEPT: dict[str, Callable[[FastAPI], None]] = {
    "wire models both ways": _model_route,
    "a Response subclass": _redirect_route,
    "no content": _empty_route,
    "a plain type, as the probes return": _plain_type_route,
}


@pytest.mark.parametrize("register", KEPT.values(), ids=KEPT)
def test_a_route_keeping_the_contract_passes(register: Callable[[FastAPI], None]) -> None:
    assert _route_on(register) == []


def test_every_api_route_keeps_the_contract() -> None:
    app = create_app(make_settings())
    try:
        routes = api_routes(app)
        violations = [violation for route in routes for violation in route_violations(route)]
    finally:
        app.state.engine.dispose()

    served = {(method, route.path_format) for route in routes for method in route.methods or ()}
    # Routes of each kind the checks read, so the test cannot pass by finding none.
    assert {
        ("GET", "/health"),
        ("GET", "/api/v1/auth/callback/{provider}"),
        ("PUT", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch"),
    } <= served
    assert len(routes) >= 20
    assert violations == []
