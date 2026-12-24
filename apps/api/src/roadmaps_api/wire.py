"""The base of every model on the wire, where JSON is camelCase (ADR-017 _STY-092 amendments_).

A request's models, nested ones included, inherit `ApiRequestModel`, and a route's plain
query parameter takes `Annotated[Model, Query()]` or an explicit `alias`. A response's
inherit `ApiResponseModel`. `ApiError.params` keeps camelCase keys by hand. Bilingual text
is `{ en, cy }` both ways: `LocalisedTextRequest` in (`ListNameRequest` for a list's
name), `LocalisedTextResponse` out.
"""

import re
from collections.abc import Callable, Mapping
from itertools import islice
from typing import Annotated, Any, Final, Protocol
from uuid import UUID

from fastapi import Header
from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    ValidationInfo,
    ValidatorFunctionWrapHandler,
    WrapValidator,
    model_validator,
)
from pydantic.alias_generators import to_camel
from pydantic_core import PydanticCustomError

from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import (
    LIST_NAME_MAX_LENGTH,
    NOTE_MAX_LENGTH,
    ROADMAP_PRODUCT_LEAD_MAX_LENGTH,
    TAG_NAME_FORBIDDEN_PATTERN,
    TAG_NAME_MAX_LENGTH,
)
from roadmaps_api.text import collapse_white_space, is_storable, is_visible_text, trim

# A 422 lists at most this many errors (`validation_error` in `errors.py`, ADR-020
# _DEF-040 amendments_).
MAX_VALIDATION_ERRORS: Final = 25
# The unknown keys an object's validation meets, one past what a 422 lists, so that it
# still says `truncated` (CHO-094).
_UNKNOWN_KEYS_VALIDATED: Final = MAX_VALIDATION_ERRORS + 1


# Lookup and redeem accept the same bounded, opaque token (STY-110 D11, D14).
InvitationToken = Annotated[str, Field(min_length=1, max_length=256)]

# The key a write replays under (ADR-017 _STY-128 amendments_).
IdempotencyKey = Annotated[UUID, Header(alias="Idempotency-Key")]

# A revision both PostgreSQL `bigint` columns and a JSON number hold exactly
# (STY-153, STY-184 D4).
MAX_REVISION: Final = 2**53 - 1


class ApiRequestModel(BaseModel):
    """Binds camelCase names alone, and refuses any key it does not declare.

    A field's snake_case name is such a key: sending it answers `extra_forbidden`, and
    `missing` beside it for a required field. Validating an object packed with unknown
    keys costs no more than validating the first few (`_bound_unknown_keys`); so that the
    keys it declares are known, a subclass that forbids unknown keys reads each field by
    its one string alias, as the camelCase generator gives it, or is refused once it is
    complete (CHO-094).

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

    @classmethod
    def __pydantic_on_complete__(cls) -> None:
        """Refuses a model forbidding unknown keys that reads a field other than by alias.

        `_bound_unknown_keys` keeps the keys a model declares by their string aliases: a
        key read by field name, or by an `AliasChoices` or `AliasPath`, could be dropped.
        Run once the model is complete, as a field typed by a model defined after it has
        no alias before then.
        """
        super().__pydantic_on_complete__()
        if cls.model_config.get("extra") == "forbid" and (
            cls.model_config.get("validate_by_name")
            or not all(
                isinstance(field.validation_alias, str) for field in cls.model_fields.values()
            )
        ):
            message = f"{cls.__name__} must read each field by one string alias alone."
            raise TypeError(message)

    @model_validator(mode="before")
    @classmethod
    def _bound_unknown_keys(cls, data: Any) -> Any:  # noqa: ANN401 - any input, as sent
        """Drops each unknown key past the bound before Pydantic meets it.

        Pydantic raises an `extra_forbidden` error per unknown key before `errors.py` caps
        what a 422 lists, so a body could make tens of thousands. An object with more keys
        than the bound is rebuilt from the keys its model declares, then the first
        `_UNKNOWN_KEYS_VALIDATED` others in the order sent, reading no further. It is still
        refused, with the same 422: Pydantic lists a model's field errors before its
        unknown keys, in the order sent, and the keys dropped come after more errors than a
        422 lists.
        """
        if (
            cls.model_config.get("extra") != "forbid"
            or not isinstance(data, Mapping)
            or len(data) <= _UNKNOWN_KEYS_VALIDATED
        ):
            return data
        declared = {
            alias
            for field in cls.model_fields.values()
            if isinstance(alias := field.validation_alias, str)
        }
        unknown = islice((key for key in data if key not in declared), _UNKNOWN_KEYS_VALIDATED)
        return {key: data[key] for key in declared if key in data} | {
            key: data[key] for key in unknown
        }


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


def stored_text(value: str) -> str:
    """A request's text as sent, or `text_not_storable`."""
    if not is_storable(value):
        error_type = "text_not_storable"
        raise PydanticCustomError(error_type, "The text holds a character that cannot be stored.")
    return value


def request_text(value: str) -> str:
    """A request's text trimmed as the editor trims it, or `text_not_storable`."""
    return trim(stored_text(value))


def collapsed_text(value: str) -> str:
    r"""Text trimmed with each inner run of white space one space, as the editor's tag input.

    The editor's `text.replace(/\s+/g, " ").trim()` (`item-tags.ts`); check the text
    storable first, with `STORED_TEXT`, and refuse any white space it must not collapse
    before it, as a tag's name refuses a line break.
    """
    return trim(collapse_white_space(value))


def visible_text(value: str) -> str:
    """The text as collapsed, or `text_invisible_character` for any a reader cannot see."""
    if not is_visible_text(value):
        error_type = "text_invisible_character"
        raise PydanticCustomError(error_type, "The text holds a character that cannot be seen.")
    return value


# A field placing a `Field` bound after any of these is bounded in code points, once
# trimmed for `REQUEST_TEXT` or collapsed for `COLLAPSED_TEXT`, answering `too_short` or
# `too_long`. `STORED_TEXT` keeps text as sent, for a value compared with one stored as it
# was read. `VISIBLE_TEXT` comes last, after `COLLAPSED_TEXT` and the bound, so that text blank
# or too long says so first (CHO-080).
REQUEST_TEXT: Final = AfterValidator(request_text)
STORED_TEXT: Final = AfterValidator(stored_text)
COLLAPSED_TEXT: Final = AfterValidator(collapsed_text)
VISIBLE_TEXT: Final = AfterValidator(visible_text)

# A list's name and a roadmap's title, each as its column holds it.
LOCALISED_TEXT_MAX_LENGTH: Final = LIST_NAME_MAX_LENGTH
# Plain aliases, not `type` statements, which the OpenAPI document would name.
LocalisedTextValue = Annotated[
    str, REQUEST_TEXT, Field(min_length=1, max_length=LOCALISED_TEXT_MAX_LENGTH)
]
# A roadmap's product lead, as its column holds it.
ProductLeadValue = Annotated[
    str, REQUEST_TEXT, Field(min_length=1, max_length=ROADMAP_PRODUCT_LEAD_MAX_LENGTH)
]
# A human note recorded on a change set, as `change_sets.note` holds it (STY-224, STY-185 D4).
ChangeSetNote = Annotated[str, REQUEST_TEXT, Field(min_length=1, max_length=NOTE_MAX_LENGTH)]


class LocalisedTextRequest(ApiRequestModel):
    """`LocalisedTextResponse`'s twin in a request (ADR-017 _STY-116 amendments_).

    English always, Welsh optional (absent or `null`); each trimmed, non-blank and at
    most 300 code points.
    """

    en: LocalisedTextValue
    cy: LocalisedTextValue | None = None


# A tenant list's name: storable, then collapsed and bounded as its column holds it
# (CHO-077), with no character that cannot be seen (CHO-080), as a tag's is beside its own
# separator rule (`TagNameValue` below).
ListNameValue = Annotated[
    str,
    STORED_TEXT,
    COLLAPSED_TEXT,
    Field(min_length=1, max_length=LIST_NAME_MAX_LENGTH),
    VISIBLE_TEXT,
]


class ListNameRequest(ApiRequestModel):
    """A tenant list's name: English always, Welsh optional (absent or `null`).

    Each trimmed with each inner run of white space one space, as the editor keeps a
    name, non-blank and at most 300 code points once collapsed, with no character that
    cannot be seen but those an emoji is spelt with.
    """

    en: ListNameValue
    cy: ListNameValue | None = None


class _Bilingual(Protocol):
    @property
    def en(self) -> str: ...
    @property
    def cy(self) -> str | None: ...


# Stands in for a language a change leaves alone while the rest is read, so every bilingual
# field `read_changed_languages` reads must take it: visible, and shorter than any bound.
_UNTOUCHED: Final = "untouched"


def read_changed_languages[Value: ApiRequestModel](
    sent: Any,  # noqa: ANN401 - any input, as sent
    base: _Bilingual | None,
    validate: Callable[[Any], Value],
) -> Value:
    """A bilingual field's new value, its rules applied only to the languages it changes.

    For a wrap validator of a list change's `value`, whose `base` is only trimmed. A
    language sent as the base has it, outer spaces aside, is kept just as the base has it,
    whatever a new one may not hold (STY-242 D9). With no base, as for a field that had no
    value or a base that was refused, every language is new.

    A kept language is only what the caller says is stored. Before writing it, refuse the
    change unless the whole pair now stored is its base or already its value
    (`list_changes.refuse_conflicts`), or a false base would store text no new value may hold.
    """
    if base is None or not isinstance(sent, Mapping):
        return validate(sent)
    untouched = {
        language: text
        for language, text in (("en", base.en), ("cy", base.cy))
        if isinstance(half := sent.get(language), str) and trim(half) == text
    }
    value = validate({**sent, **dict.fromkeys(untouched, _UNTOUCHED)})
    return value.model_copy(update=untouched)


def _keep_untouched_languages(
    sent: Any,  # noqa: ANN401 - any input, as sent
    validate: ValidatorFunctionWrapHandler,
    info: ValidationInfo,
) -> Any:  # noqa: ANN401 - the field's own type
    return read_changed_languages(sent, info.data.get("base"), validate)


# Annotates a list change's bilingual `value`, declared after its `base`, so that the
# languages it leaves as its base are kept (`read_changed_languages`). Its service must refuse
# a base that is not the stored pair (`list_changes.refuse_conflicts`).
KEEPS_UNTOUCHED_LANGUAGES: Final = WrapValidator(_keep_untouched_languages)


class ListNameChange(ApiRequestModel):
    """The name the editor showed (`base`) and the one it becomes (`value`), both languages.

    A Welsh name absent or `null` is none, so a `value` without one clears it. The base is
    only trimmed, so it matches a name stored before names were collapsed or refused for a
    character that cannot be seen; a language the change leaves as its base is kept just as
    the base has it, and one it changes is read as a new name is (STY-242 D9).
    """

    base: LocalisedTextRequest
    value: Annotated[ListNameRequest, KEEPS_UNTOUCHED_LANGUAGES]


_TAG_NAME_SEPARATOR: Final = re.compile(TAG_NAME_FORBIDDEN_PATTERN)


def _without_tag_separators(value: str) -> str:
    """The tag name as sent, or `tag_name_separator` for a comma or line break anywhere in it.

    Checked before white space is collapsed, so a line break is refused, not made a space.
    """
    if _TAG_NAME_SEPARATOR.search(value):
        error_type = "tag_name_separator"
        raise PydanticCustomError(error_type, "A tag's name holds no comma or line break.")
    return value


# Storable, with no separator, then collapsed and bounded as `tags.name_*` holds it, with no
# character that cannot be seen (STY-144 D2, D4, CHO-080; shared with `scratch_payload.py`
# per STY-183 D6).
TagNameValue = Annotated[
    str,
    STORED_TEXT,
    AfterValidator(_without_tag_separators),
    COLLAPSED_TEXT,
    Field(min_length=1, max_length=TAG_NAME_MAX_LENGTH),
    VISIBLE_TEXT,
]


class TagNameRequest(ApiRequestModel):
    """A tag's name: English always, Welsh optional (absent or `null`)."""

    en: TagNameValue
    cy: TagNameValue | None = None


def localised_text(text: _Bilingual) -> LocalisedText:
    """Maps a request's `{ en, cy }` object to the bilingual text a service takes."""
    return LocalisedText(en=text.en, cy=text.cy)


def localised(text: LocalisedText) -> LocalisedTextResponse:
    """Maps a service's bilingual text to its `{ en, cy }` object on the wire."""
    return LocalisedTextResponse(en=text.en, cy=text.cy)


def optional_localised(text: LocalisedText | None) -> LocalisedTextResponse | None:
    """Maps optional bilingual text, absent as a whole, to the wire (`null` when absent)."""
    return None if text is None else localised(text)
