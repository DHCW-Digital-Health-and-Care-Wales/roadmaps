# CHO-094: Request models validate a bounded number of unknown keys

- **Status**: Done — 2026-12-08; `ApiRequestModel` validates at most 26 unknown keys per
  object, with every 422 unchanged
- **Type**: Chore
- **Area**: API + Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-017 (_Errors_), ADR-020 (_CHO-053 amendments_, _DEF-040
  amendments_, _DEF-043 amendments_; this chore adds _CHO-094 amendments_)
- **Suggested model**: Opus — untrusted input at an unauthenticated trust boundary, in
  the base every request model inherits
- **Delivered**: _(PR link in merge history)_

## Summary

Found in STY-153's security review. Pydantic raises one `extra_forbidden` error per
unknown key before `validation_error` (`apps/api/src/roadmaps_api/errors.py`) keeps the
25 a 422 lists, so the cap bounds the response, not the validation work. Every
`ApiRequestModel` refuses unknown keys, `SignInStartRequest` among them, which takes no
session: one sign-in within the 1 MiB body limit made over 110,000 errors and 100 MiB of
them. Done is every request model validating a bounded number of unknown keys per
object, each refusal and its 422 as they were.

## Measurement

At commit `1fe7ba89` (Pydantic 2.14.4, FastAPI 0.165.0), a sign-in body of one declared
key and 111,845 unknown ones (1,048,567 bytes, under the 1 MiB limit):

| Area                                                    | Measurement                                                              | Verdict                               |
| ------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------- |
| `SignInStartRequest.model_validate`                     | 111,845 `extra_forbidden` errors; `errors()` alone took 0.15 s           | Bound unknown keys at the model       |
| `POST /api/v1/auth/sign-in` through `TestClient`        | 422 in 0.36 s; peak traced Python allocation 100.6 MiB, for 25 errors    | Bound unknown keys at the model       |
| Every other `ApiRequestModel` (`extra="forbid"`)        | The same per object, nested models included, on routes that need sign-in | Bound in the base, as sign-in's model |
| `CallbackQuery` (`extra="ignore"`), header-style models | Unknown keys ignored without an error each                               | Leave as they are                     |

## Acceptance criteria

### S1: A request model validates at most 26 unknown keys per object

**Given** any `ApiRequestModel` that refuses unknown keys, nested ones included
**When** it validates an object holding more than 26 keys it does not declare
**Then** Pydantic meets every key the model declares and only the first 26 others, in the
order sent: the object is still refused, its declared keys' errors are unchanged, and
there are 26 `extra_forbidden` errors, not one per unknown key

### S2: Signing in with a body packed with unknown keys answers the same 422 at bounded cost

**Given** `POST /api/v1/auth/sign-in` with no session
**When** the body holds tens of thousands of unknown keys within the 1 MiB body limit
**Then** validation raises 26 errors, and the 422 is `request.invalid` with 25
`{"loc": ["body"], "type": "extra_forbidden"}` entries and `"truncated": true`, naming no
unknown key

### S3: A model that does not refuse unknown keys, and an input that is not an object, are as they were

**Given** an `ApiRequestModel` subclass with `extra="ignore"` or `extra="allow"`, or an
input that is not a mapping
**When** it is validated
**Then** an ignoring model ignores every unknown key, an allowing one keeps them all, and
an input that is not an object answers `model_type` as before

### S4: ADR-020 states the bound

**Given** ADR-020's _Consequences_, which said unknown-key validation was bounded only by
the body limit
**When** this chore is delivered
**Then** it says unknown keys are bounded per object by `ApiRequestModel`

### S5: A request model that could lose a key it declares is refused as it is defined

**Given** an `ApiRequestModel` subclass that forbids unknown keys
**When** it reads a field by name as well as by alias, or by an `AliasChoices` or
`AliasPath`
**Then** defining it raises `TypeError`, so no key it declares is taken for an unknown one
and dropped; a subclass that does not forbid unknown keys may read fields so

## Decisions

- **D1** (owner, 2026-12-08, STY-153 security review follow-up): fix the unknown-key
  amplification in one PR with this chore, the record archived as Done in it.
- **D2** (agent, 2026-12-08, design): bound it in `ApiRequestModel` with a public
  Pydantic `model_validator(mode="before")` that rebuilds an object holding more than 26
  keys from its model's declared keys and its first 26 others, rather than changing
  `extra`, raising an error of its own or parsing JSON by hand. It reads only
  `model_config` and `model_fields`, walks no schema and touches no private framework
  internals (ADR-020 _CHO-053 amendments_), and leaves Pydantic to raise each
  `extra_forbidden` error, so `validation_error`'s `loc` trimming and cap apply unchanged.
  26 is one past `MAX_VALIDATION_ERRORS` (now in `wire.py`, which `errors.py` imports), so
  a 422 says `truncated` exactly when it did before. Recorded in ADR-020 as _CHO-094
  amendments_, narrowing _DEF-043 amendments_'s "no custom pre-validation framework
  layer" for unknown keys alone; awaiting the owner's acceptance in the PR.
- **D3** (agent, 2026-12-08, Round 1 security and quality review): the validator knows a
  model's declared keys by their string aliases, so a model forbidding unknown keys that
  read a field by name or by an `AliasChoices` or `AliasPath` could have a declared key
  dropped, and a refused body accepted. No model does; rather than rest on that
  inventory, `ApiRequestModel.__pydantic_on_complete__` refuses such a model once it is
  complete (S5), over skipping the bound for it, which would bring the amplification back
  unseen. Recorded in ADR-020's _CHO-094 amendments_ beside D2; awaiting the owner's
  acceptance in the PR.

## Delivery

### Departures

- **The record's ID** (agent, before the PR): briefed as CHO-081, the next free ID when
  delivery began; PR #508 took CHO-081 to CHO-093 while it ran, so this record takes
  CHO-094, the next free ID across the tree, the archive and open PRs (`docs/AGENTS.md`).
- **S5, when a model is refused** (agent, review round 2): the check runs once a model is
  complete, not as its class statement ends, since a field typed by a model defined after
  it has no alias until then. A model is refused as it is defined, or, when it refers to
  a model defined after it, once that is resolved.

### Contract for dependents

- Every `ApiRequestModel` that refuses unknown keys validates at most 26 per object
  (`_bound_unknown_keys` in `apps/api/src/roadmaps_api/wire.py`); a model setting
  `extra="ignore"` or `extra="allow"` gets every key, as before.
- Such a model reads each field by its one string alias: setting `validate_by_name` or an
  `AliasChoices` or `AliasPath` on it raises `TypeError` once it is complete. A header or
  cookie model, which sets `extra="ignore"`, may still. A model may refer to one defined
  after it.
- Only validation is bounded: parsing a body packed with unknown keys still grows with it,
  bounded by the 1 MiB body limit.
- A 422 is byte-for-byte what it was: Pydantic lists a model's field errors before its
  unknown keys, in the order sent, and a 422 lists 25, so the keys dropped past the 26th
  never reached it.
- `MAX_VALIDATION_ERRORS`, the 25 a 422 lists, lives in `wire.py`; `errors.py` imports it.
- `apps/api/openapi.json` and `packages/api-types` are unchanged: a before-validator adds
  nothing to the schema.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/test_wire.py` (`test_a_request_model_validates_a_bounded_number_of_unknown_keys`: at the bound, one past it, a declared key after 10,000 unknown ones, a required key missing among them, a nested model's). Written first: four of its five cases failed (27 or 10,000 errors where 26 were expected); the case at the bound passed, as it holds behaviour already there. A differential run of 240 randomised bodies (sign-in, roadmap creation, the scratch payload and a family change, unknown keys at every depth) gave identical 422 `params` before and after the change.                                                                    |
| S2       | `apps/api/tests/test_wire.py` (`test_signing_in_validates_a_bounded_number_of_unknown_keys`, counting the errors raised through a wrapped `RequestValidationError` handler). Written first: it failed with 30,000 errors raised. Observed on the 111,845-key body of _Measurement_: 26 errors, the 422 in 0.05 s (from 0.36 s), peak traced Python allocation 15.0 MiB (from 100.6 MiB), what remains being the parsed body itself.                                                                                                                                                                                                                                  |
| S3       | `apps/api/tests/test_wire.py` (`test_a_request_model_not_forbidding_unknown_keys_takes_any_number`, `test_a_request_model_refuses_what_is_not_an_object_with_model_type`). Shown red by breaking each condition: dropping the `extra` check failed the allowing case (10,000 keys kept became 26); dropping the mapping check failed the non-object case. The condition skipping an object of at most 26 keys changes no result, only spares rebuilding it.                                                                                                                                                                                                          |
| S4       | `docs/adr/ADR-020-the-editor-and-the-api-share-one-origin.md` (_CHO-094 amendments_, _Consequences_); `pnpm format:check && pnpm test:docs` and the live-docs sweep.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| S5       | `apps/api/tests/test_wire.py` (`test_a_request_model_forbidding_unknown_keys_reads_each_field_by_one_alias`: by name as well, by a choice of aliases, by a path; `test_a_request_model_not_forbidding_unknown_keys_may_read_fields_otherwise`, `test_a_request_model_may_refer_to_one_defined_after_it`). Written first, in review: the three refused definitions failed (no `TypeError`). Shown red by breaking each condition: dropping the `extra` check failed the not-forbidding case; dropping the `validate_by_name` check failed the by-name case. The forward-reference case, written first in round 2, failed with the check run as the class was defined. |
