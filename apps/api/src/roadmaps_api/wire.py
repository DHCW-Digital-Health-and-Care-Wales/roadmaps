"""The base of every model on the wire, where JSON is camelCase (ADR-017 _STY-092 amendments_).

A request's models, nested ones included, inherit `ApiRequestModel`, and a route's plain
query parameter takes `Annotated[Model, Query()]` or an explicit `alias`. A response's
inherit `ApiResponseModel`. `ApiError.params` keeps camelCase keys by hand. Bilingual text
is `{ en, cy }` both ways: `LocalisedTextRequest` in, `LocalisedTextResponse` out.
"""

from typing import Annotated, Final

from pydantic import AfterValidator, BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from pydantic_core import PydanticCustomError

from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.text import trim


class ApiRequestModel(BaseModel):
    """Binds camelCase names alone, and refuses any key it does not declare.

    A field's snake_case name is such a key: sending it answers `extra_forbidden`, and
    `missing` beside it for a required field.

    Which keys a model is given is FastAPI's choice (as 0.163 makes it):

    - A query model is given the whole query string. A route with one takes no other
      query parameter, whether its own, a dependency's or one given where its router is
      included, or it refuses valid requests. Where another party writes the query, as a
      sign-in provider's callback, which may add parameters of its own, take plain
      aliased parameters or set `extra="ignore"`. Plain query parameters ignore keys
      they do not declare.
    - A header or cookie model is given every header or cookie, so it sets
      `extra="ignore"`. A header model's field reads the header its alias names, here the
      camelCase one, so give each the header's name as an explicit `alias`.
    - Several body parameters, or an embedded one, are each read from the body by name,
      and its other top-level keys are ignored: take a body as one model, not embedded.
    """

    model_config = ConfigDict(
        alias_generator=to_camel,
        serialize_by_alias=True,
        validate_by_alias=True,
        validate_by_name=False,
        extra="forbid",
    )


class ApiResponseModel(BaseModel):
    """Built by snake_case field names in Python, serialised in camelCase."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        serialize_by_alias=True,
        validate_by_alias=True,
        validate_by_name=True,
    )


class LocalisedTextResponse(ApiResponseModel):
    """Bilingual text: English always, Welsh beside it or null (ADR-017 _STY-116 amendments_).

    An optional bilingual field is `LocalisedTextResponse | None` as a whole, so Welsh
    without English cannot be sent.
    """

    en: str
    cy: str | None


def _is_storable(value: str) -> bool:
    """Whether PostgreSQL can hold the text.

    JSON may escape a NUL, which a `text` column cannot store, or an unpaired UTF-16
    surrogate, which UTF-8 cannot encode.
    """
    try:
        value.encode()
    except UnicodeEncodeError:
        return False
    return "\x00" not in value


def request_text(value: str) -> str:
    """A request's text trimmed as the editor trims it, or `text_not_storable`."""
    if not _is_storable(value):
        error_type = "text_not_storable"
        raise PydanticCustomError(error_type, "The text holds a character that cannot be stored.")
    return trim(value)


# A field placing a `Field` bound after it is bounded in code points once trimmed,
# answering `too_short` or `too_long`.
REQUEST_TEXT: Final = AfterValidator(request_text)

LOCALISED_TEXT_MAX_LENGTH: Final = 300
# A plain alias, not a `type` statement, which the OpenAPI document would name.
LocalisedTextValue = Annotated[
    str, REQUEST_TEXT, Field(min_length=1, max_length=LOCALISED_TEXT_MAX_LENGTH)
]


class LocalisedTextRequest(ApiRequestModel):
    """`LocalisedTextResponse`'s twin in a request (ADR-017 _STY-116 amendments_).

    English always, Welsh optional (absent or `null`); each trimmed, non-blank and at
    most 300 code points.
    """

    en: LocalisedTextValue
    cy: LocalisedTextValue | None = None


def localised_text(text: LocalisedTextRequest) -> LocalisedText:
    """Maps a request's `{ en, cy }` object to the bilingual text a service takes."""
    return LocalisedText(en=text.en, cy=text.cy)


def localised(text: LocalisedText) -> LocalisedTextResponse:
    """Maps a service's bilingual text to its `{ en, cy }` object on the wire."""
    return LocalisedTextResponse(en=text.en, cy=text.cy)


def optional_localised(text: LocalisedText | None) -> LocalisedTextResponse | None:
    """Maps optional bilingual text, absent as a whole, to the wire (`null` when absent)."""
    return None if text is None else localised(text)
