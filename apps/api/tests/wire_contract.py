"""Checks every route against the API's contract (`apps/api/AGENTS.md`, _The contract_).

Each check returns what it finds wrong, as messages naming the route or field, so a test
lists every breach at once and `test_wire_contract.py` can try each one on a throwaway
app or model. A route is checked as FastAPI serves it: its effective dependencies, those
its router is included with among them.

- A handler is synchronous (`def`), as `apps/api/AGENTS.md` _Layering_ holds routes.
- A response is declared by the return annotation alone: no `response_model=` apart from
  it, and every model it reaches, nested ones included, inherits `ApiResponseModel`. A
  `Response` subclass, `None` and a plain type such as the probes' `dict[str, str]` reach
  no model; nothing outside a model may be `Any` or `object`.
- Every model a request reaches (its body, query, header, cookie and path parameters, its
  dependencies' included, and every model nested in those) inherits `ApiRequestModel`.
- Every collection in a reachable `ApiRequestModel`, and in a parameter outside one,
  nested type arguments included, is a concrete builtin bounded by `max_length`, with
  `FailFast()` on a `dict`, `set`, `frozenset` and variadic `tuple`, and a `dict`'s `str`
  key bounded by `max_length`. A bound on a union holds only a nullable type, since
  Pydantic checks it on any other union once every entry is validated.

A redundant `response_model=` naming the return annotation itself is the one breach a
running app cannot tell apart, and declares nothing other than the annotation does. A
field typed `Any`, `object` or a bare `Json`, or by a generic this module cannot read, is
refused, since no bound can be read from it.
"""

import dataclasses
import inspect
from collections.abc import Callable, Iterable, Iterator
from types import UnionType
from typing import (
    Annotated,
    Any,
    Literal,
    TypeAliasType,
    TypeIs,
    Union,
    get_args,
    get_origin,
    is_typeddict,
)

import annotated_types
from fastapi import FastAPI, Response
from fastapi._compat import ModelField
from fastapi.dependencies.models import Dependant
from fastapi.dependencies.utils import get_typed_return_annotation
from fastapi.routing import APIRoute, RouteContext, iter_route_contexts
from pydantic import BaseModel, FailFast, Json
from pydantic.fields import FieldInfo

from roadmaps_api.wire import ApiRequestModel, ApiResponseModel

_CONCRETE_COLLECTIONS = (list, dict, set, frozenset, tuple)
# Collections that must stop at their first invalid entry, besides holding a bound.
_FAIL_FAST_COLLECTIONS = (dict, set, frozenset, tuple)
# Iterable types that are text or bytes, never a collection the rule bounds.
_TEXT_TYPES = (str, bytes, bytearray, memoryview)
_UNBOUNDED = (Any, object)


def api_routes(app: FastAPI) -> list[RouteContext]:
    """Each of `app`'s FastAPI routes as served, included routers' routes among them."""
    return [
        ctx for ctx in iter_route_contexts(app.routes) if isinstance(ctx.original_route, APIRoute)
    ]


def route_violations(ctx: RouteContext) -> list[str]:
    """What `ctx`'s route breaks of the contract, each message naming the route."""
    route = f"{' '.join(sorted(ctx.methods or ()))} {ctx.path_format}"
    endpoint = ctx.endpoint
    assert endpoint is not None, "a FastAPI route has a handler"
    found = [
        *_handler_violations(endpoint),
        *_response_violations(endpoint, ctx.response_model),
        *request_violations(ctx.dependant),
    ]
    return [f"{route}: {violation}" for violation in found]


def _handler_violations(endpoint: Callable[..., object]) -> list[str]:
    if inspect.iscoroutinefunction(endpoint) or inspect.isasyncgenfunction(endpoint):
        return ["its handler is asynchronous, not a plain def"]
    return []


def _response_violations(endpoint: Callable[..., object], response_model: object) -> list[str]:
    if inspect.signature(endpoint).return_annotation is inspect.Signature.empty:
        return ["its handler declares no return annotation"]
    annotation = get_typed_return_annotation(endpoint)
    declared = None if _is_response_class(annotation) else annotation
    if response_model != declared:
        return [f"it sets response_model={response_model!r} apart from its return annotation"]
    return [
        *(
            f"its response reaches {model.__qualname__}, not an ApiResponseModel"
            for model in reachable_models(annotation)
            if not issubclass(model, ApiResponseModel)
        ),
        *_response_value_violations(annotation, "its response"),
    ]


def _response_value_violations(annotation: object, where: str) -> list[str]:
    """Each part of a response outside its models that may hold any value, as `Any` may."""
    node, _ = _unwrap(annotation, ())
    if node in _UNBOUNDED:
        return [f"{where} takes any value, which no bound holds"]
    if _is_model(node) or get_origin(node) is Literal:
        return []
    entry = where if get_origin(node) in {Union, UnionType} else f"{where} entry"
    return [
        violation
        for argument in get_args(node)
        if argument is not Ellipsis
        for violation in _response_value_violations(argument, entry)
    ]


def request_violations(dependant: Dependant) -> list[str]:
    """What a request's parameters, and the models they reach, break of the contract.

    A parameter outside a model, as `ids: Annotated[list[UUID], Query()]`, is held to the
    bounds a model's field is.
    """
    found: list[str] = []
    for parameter in _request_parameters(dependant):
        where = f"parameter {parameter.name}"
        info = parameter.field_info
        found.extend(_bound_violations(info.annotation, tuple(info.metadata), where))
    for model in _request_models(dependant):
        if issubclass(model, ApiRequestModel):
            found.extend(collection_violations(model))
        else:
            found.append(f"its request reaches {model.__qualname__}, not an ApiRequestModel")
    return found


def _request_models(dependant: Dependant) -> list[type]:
    """Each model reached by `dependant`'s parameters and its dependencies', once."""
    models: dict[type, None] = {}
    for parameter in _request_parameters(dependant):
        models.update(dict.fromkeys(reachable_models(parameter.field_info.annotation)))
    return list(models)


def _request_parameters(dependant: Dependant) -> Iterator[ModelField]:
    parameters = (
        *dependant.path_params,
        *dependant.query_params,
        *dependant.header_params,
        *dependant.cookie_params,
        *dependant.body_params,
    )
    yield from parameters
    for dependency in dependant.dependencies:
        yield from _request_parameters(dependency)


def reachable_models(annotation: object) -> list[type]:
    """Each model `annotation` reaches through its type arguments and models' fields, once.

    A model is a Pydantic model, a dataclass or a `TypedDict`; only a Pydantic model's
    fields are followed, since the others break the contract wherever they are met.
    """
    found: dict[type, None] = {}

    def visit(node: object) -> None:
        node, _ = _unwrap(node, ())
        if not _is_model(node):
            for argument in get_args(node):
                visit(argument)
        elif node not in found:
            found[node] = None
            if issubclass(node, BaseModel):
                for field in node.model_fields.values():
                    visit(field.annotation)

    visit(annotation)
    return list(found)


def collection_violations(model: type[BaseModel]) -> list[str]:
    """Each unbounded collection among `model`'s own fields, nested type arguments included.

    A model a field reaches is not entered: it is checked as a reachable model itself.
    """
    found: list[str] = []
    for name, field in model.model_fields.items():
        where = f"{model.__qualname__}.{name}"
        found.extend(_bound_violations(field.annotation, tuple(field.metadata), where))
    return found


def _bound_violations(annotation: object, metadata: tuple[object, ...], where: str) -> list[str]:
    node, metadata = _unwrap(annotation, metadata)
    origin = get_origin(node) or node
    arguments = get_args(node)
    if origin in {Union, UnionType}:
        # A bound on a nullable type, as `Annotated[list[int] | None, Field(...)]`, holds that
        # type. On any other union Pydantic checks it only once every entry is validated, so
        # each member needs a bound of its own.
        members = [member for member in arguments if member is not type(None)]
        held = metadata if len(members) == 1 else ()
        return [v for member in members for v in _bound_violations(member, held, where)]
    if isinstance(origin, type) and origin in _CONCRETE_COLLECTIONS:
        return _concrete_collection_violations(origin, arguments, metadata, where)
    violation = _leaf_violation(node, origin, arguments)
    return [] if violation is None else [f"{where} {violation}"]


def _leaf_violation(node: object, origin: object, arguments: tuple[object, ...]) -> str | None:
    """What is wrong with a type that is neither a union nor a concrete collection."""
    if node in _UNBOUNDED:
        return "takes any value, which no bound holds"
    if node is Json:
        return "takes any JSON, which no bound holds"
    if origin is Literal or _is_model(node):
        return None
    if (
        isinstance(origin, type)
        and issubclass(origin, Iterable)
        and not issubclass(origin, _TEXT_TYPES)
    ):
        return f"is a {origin.__qualname__}, not a concrete list, dict, set, frozenset or tuple"
    if arguments or not isinstance(node, type):
        return f"has a type the contract check cannot read: {node!r}"
    return None


def _concrete_collection_violations(
    origin: type, arguments: tuple[object, ...], metadata: tuple[object, ...], where: str
) -> list[str]:
    fixed = origin is tuple and bool(arguments) and arguments[-1] is not Ellipsis
    found: list[str] = []
    if not fixed and not _has_max_length(metadata):
        found.append(f"{where} is a {origin.__name__} without max_length")
    if not fixed and origin in _FAIL_FAST_COLLECTIONS and not _fails_fast(metadata):
        found.append(f"{where} is a {origin.__name__} without FailFast()")
    entries = [argument for argument in arguments if argument is not Ellipsis] or [Any]
    if origin is dict:
        key, value = (entries * 2)[:2]
        found.extend(_key_violations(key, (), where))
        entries = [value]
    for entry in entries:
        found.extend(_bound_violations(entry, (), f"{where} entry"))
    return found


def _key_violations(key: object, metadata: tuple[object, ...], where: str) -> list[str]:
    """A `dict` key's breaches: each `str` it may be, union members included, needs a bound."""
    node, metadata = _unwrap(key, metadata)
    if get_origin(node) in {Union, UnionType}:
        return [v for member in get_args(node) for v in _key_violations(member, metadata, where)]
    if isinstance(node, type) and issubclass(node, str):
        return [] if _has_max_length(metadata) else [f"{where} has a str key without max_length"]
    return _bound_violations(node, metadata, f"{where} key")


def _unwrap(annotation: object, metadata: tuple[object, ...]) -> tuple[object, tuple[object, ...]]:
    """`annotation` without `Annotated` or `type` aliases, beside the metadata they held."""
    while True:
        if isinstance(annotation, TypeAliasType):
            annotation = annotation.__value__
        elif get_origin(annotation) is Annotated:
            metadata = (*metadata, *getattr(annotation, "__metadata__", ()))
            annotation = getattr(annotation, "__origin__", annotation)
        else:
            return annotation, metadata


def _constraints(metadata: Iterable[object]) -> Iterator[object]:
    """Each constraint in `metadata`, those a `Field` or `StringConstraints` groups included."""
    for entry in metadata:
        if isinstance(entry, FieldInfo):
            yield from _constraints(entry.metadata)
        elif isinstance(entry, annotated_types.GroupedMetadata):
            yield from _constraints(entry)
        else:
            yield entry


def _has_max_length(metadata: Iterable[object]) -> bool:
    return any(isinstance(entry, annotated_types.MaxLen) for entry in _constraints(metadata))


def _fails_fast(metadata: Iterable[object]) -> bool:
    return any(isinstance(entry, FailFast) and entry.fail_fast for entry in _constraints(metadata))


def _is_model(node: object) -> TypeIs[type]:
    return isinstance(node, type) and (
        issubclass(node, BaseModel) or dataclasses.is_dataclass(node) or is_typeddict(node)
    )


def _is_response_class(annotation: object) -> bool:
    return isinstance(annotation, type) and issubclass(annotation, Response)
