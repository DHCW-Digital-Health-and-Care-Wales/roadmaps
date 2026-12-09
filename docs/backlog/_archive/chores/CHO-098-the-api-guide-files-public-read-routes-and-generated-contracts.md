# CHO-098: The API guide files public-read routes and the public contract's generated files

- **Status**: Done — delivered by STY-161's retrospective; archived
- **Type**: Docs
- **Area**: Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-017 §STY-157 amendments, ADR-019 §STY-157 amendments
- **Suggested model**: Sonnet — two corrections to `apps/api/AGENTS.md`, checked against the
  `writing-for-agents` skill
- **Delivered**: _(PR link in merge history)_

## Summary

`STY-161` added `PUBLIC_READ_ROUTES`, the allow-list `verify_app_routes` admits in public mode
alone, and a second committed contract (`apps/api/openapi-public.json`, generated into
`packages/api-types/src/public/generated/`). `apps/api/AGENTS.md` still sends every new
`public()` route to `PUBLIC_ROUTES`, which both modes admit, and names only the editor's
document and generated directory as generated. An agent adding the deferred per-roadmap public
read by the guide would make the editor host admit it at start-up (the public-mode route-set
test catches it afterwards). Done: both lines state the current rule.

## Measurement

At commit `cf93c8ef` (STY-161's reviewed head):

| Area                                         | Measurement                                                                 | Verdict    |
| -------------------------------------------- | --------------------------------------------------------------------------- | ---------- |
| `apps/api/AGENTS.md`, _Route policies_       | names `PUBLIC_ROUTES` alone for a new `public()` route                      | to correct |
| `apps/api/AGENTS.md`, _The contract_         | names `apps/api/openapi.json` and `packages/api-types/src/generated/` alone | to correct |
| `implement-story` `references/delegation.md` | _Generated files_ lists the editor's document and generated directory alone | to correct |

Raised by three of STY-161's reviewers (quality rounds 1 and 2, correctness A, security).

## Acceptance criteria

### S1: The guide sends a public-read route to its own allow-list

**Given** `apps/api/AGENTS.md`'s _Route policies_
**When** an agent adds an unauthenticated route served in public mode alone
**Then** the guide names `PUBLIC_READ_ROUTES` for it and `PUBLIC_ROUTES` for a `public()` route
both modes serve.

### S2: Both contracts' generated files are named as generated

**Given** `apps/api/AGENTS.md`'s _The contract_ and `references/delegation.md`'s _Generated
files_
**When** an agent or reviewer meets `apps/api/openapi-public.json` or
`packages/api-types/src/public/generated/`
**Then** each is named as generated, never edited by hand, and read structurally once its check
passes.

## Decisions

## Delivery

### Departures

- **S1, which list takes the rest** (agent): the guide sends every `public()` route that
  public mode does not alone serve to `PUBLIC_ROUTES`, not only one both modes serve. Three
  of the routes that list holds, sign-in's, are mounted in editor mode alone.
- **Two more statements** (agent, review round 1): `public()`'s docstring
  (`apps/api/src/roadmaps_api/authz/policies.py`) and row TM-39 of
  `docs/analysis/identity-threat-model.md` also named `PUBLIC_ROUTES` alone; both are
  corrected with the three lines.

### Contract for dependents

- A `public()` route that public mode alone serves goes in `PUBLIC_READ_ROUTES`, any other
  in `PUBLIC_ROUTES` (`apps/api/AGENTS.md`, _Route policies_).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `apps/api/AGENTS.md`, _Route policies_, read against `verify_app_routes` (`apps/api/src/roadmaps_api/authz/routing.py`), which admits `PUBLIC_READ_ROUTES` only under `serves_public_read`.                                                                                                      |
| S2       | `apps/api/AGENTS.md`, _The contract_, and `delegation.md`, _Generated files_, name all four paths. The two checks _Generated files_ names cover them: `tools/export_openapi.py`'s `DOCUMENTS` holds both documents, and `packages/api-types/scripts/contract.ts`'s `CONTRACTS` both directories. |
