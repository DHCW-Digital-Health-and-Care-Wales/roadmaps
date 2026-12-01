"""The API's OpenAPI document, the contract the editor's schemas are generated from.

FastAPI builds it from the routes; here it also names every error code and the one
refusal shape (ADR-017 _Errors_), in place of FastAPI's own for a 422, which the API
never sends, and declares each path parameter a route's policy reads from the request
rather than a handler parameter, as a tenant route's `{tenantSlug}` (STY-116 S5).
"""

import re
from typing import Any, Final

from fastapi import FastAPI
from fastapi.openapi.constants import REF_PREFIX

from roadmaps_api.errors import ErrorResponse

# The schemas FastAPI documents its own 422 with.
FASTAPI_SCHEMAS: Final = ("HTTPValidationError", "ValidationError")
_PATH_PARAMETER: Final = re.compile(r"{([^}]+)}")


def shape_openapi_document(app: FastAPI) -> None:
    """Shapes `app.openapi()`, which the local live document serves too."""
    build = app.openapi

    def openapi() -> dict[str, Any]:
        # FastAPI keeps the document until the routes change, and shaping it again
        # changes nothing.
        document = build()
        _add_refusal_schemas(document)
        _point_422s_at_the_envelope(document)
        _declare_path_parameters(document)
        return document

    app.openapi = openapi


def _add_refusal_schemas(document: dict[str, Any]) -> None:
    envelope = ErrorResponse.model_json_schema(
        mode="serialization", ref_template=REF_PREFIX + "{model}"
    )
    components = document.setdefault("components", {})
    schemas = components.setdefault("schemas", {})
    schemas.update(envelope.pop("$defs"))
    schemas[ErrorResponse.__name__] = envelope
    for name in FASTAPI_SCHEMAS:
        schemas.pop(name, None)
    components["schemas"] = dict(sorted(schemas.items()))


def _point_422s_at_the_envelope(document: dict[str, Any]) -> None:
    fastapi_ref = {"$ref": REF_PREFIX + FASTAPI_SCHEMAS[0]}
    for path in document["paths"].values():
        for operation in path.values():
            content = operation["responses"].get("422", {}).get("content", {})
            for media in content.values():
                if media.get("schema") == fastapi_ref:
                    media["schema"] = {"$ref": REF_PREFIX + ErrorResponse.__name__}


def _declare_path_parameters(document: dict[str, Any]) -> None:
    for path, operations in document["paths"].items():
        names = _PATH_PARAMETER.findall(path)
        for operation in operations.values():
            parameters = operation.setdefault("parameters", [])
            declared = {p["name"] for p in parameters if p["in"] == "path"}
            parameters[:0] = [
                {"name": name, "in": "path", "required": True, "schema": {"type": "string"}}
                for name in names
                if name not in declared
            ]
            if not parameters:
                del operation["parameters"]
