# CHO-054: Align the API guide's refusal rule with ADR-020's 422 `loc` rule

- **Status**: Done
- **Type**: Docs
- **Area**: API + Docs
- **Epic**: standalone
- **Depends on**: CHO-053 (hard), DEF-040 (hard)
- **Binding ADRs**: ADR-020 (_CHO-053 amendments_, _DEF-040 amendments_)
- **Suggested model**: Haiku — one-line guide correction
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/385

## Summary

A 422 response omits submitted values, error messages and forbidden keys, while passing
other Pydantic `loc` segments (such as a dictionary key) through with string segments
truncated past 128 characters. It also caps `params.errors` at 25 entries, setting
`"truncated": true` only when more exist (ADR-020 _CHO-053 amendments_, _DEF-040
amendments_). The _Errors and responses_ section of `apps/api/AGENTS.md` still states an
absolute rule ("Never put submitted input, an exception's text or a traceback in a
response"), which contradicts those amendments. Done: sharpen that line to state the exact
refusal rule (no submitted value, exception text, traceback or forbidden key; link ADR-020
for the 422 `loc` pass-through, truncation and cap rules).

## Measurement

At commit `5430f6e8` (`origin/main`), `apps/api/AGENTS.md:60` reads:

> Never put submitted input, an exception's text or a traceback in a response, and send
> no CORS header (`apps/api/src/roadmaps_api/middleware.py`, ADR-020).

All three CHO-053 review lanes (Opus, Sonnet, Fable 5.2) handed that line off as broader
than ADR-020 _CHO-053 amendments_ for follow-up outside the delivery PR.

## Acceptance criteria

### S1: `apps/api/AGENTS.md` matches ADR-020 _CHO-053 amendments_

**Given** ADR-020 _CHO-053 amendments_ on `main`
**When** an agent reads `apps/api/AGENTS.md` under _Errors and responses_
**Then** the line forbids submitted values, exception text, tracebacks and forbidden keys
without falsely claiming no caller-chosen dictionary key can appear in a 422's `loc`,
and `pnpm format:check && pnpm test:docs` pass

## Decisions

- **D1** (agent, 2026-11-25, CHO-053 retro): recorded as a standalone chore rather than
  editing `apps/api/AGENTS.md` directly in the retro PR, which branched while PR #318
  (CHO-053) was still open.
- **D2** (agent, 2026-11-25, DEF-040 delivery): DEF-040 amended ADR-020 to cap
  `params.errors` at 25 entries (`"truncated": true` only when more) and truncate
  remaining string `loc` segments past 128 characters to 127 characters plus `"…"`; S1's
  guide update must match both `_CHO-053 amendments_` and `_DEF-040 amendments_`.

## Delivery

### Departures

- The refusal rule and the CORS rule, one bullet at `5430f6e8`, are now two, one rule
  each; the CORS rule is unchanged (agent).
- The guide names ADR-020's amendments by what they set (a 422's `loc` trimming, string
  segment truncation and error cap) rather than as `_CHO-053 amendments_` and
  `_DEF-040 amendments_`, since `build/agent-guides.test.ts` refuses a record ID in any
  guide file but `docs/AGENTS.md`; it leaves the limits (128-character segments, 25
  listed errors) to the ADR and `apps/api/src/roadmaps_api/errors.py` as their single
  source, and spells the forbidden key as the unknown key an `extra_forbidden` error
  names (agent).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/AGENTS.md` (_Errors and responses_) forbids a submitted value, an exception's text, a traceback and the unknown key an `extra_forbidden` error names, keeps the `middleware.py` pointer for an unexpected error, says a 422's `loc` may still hold a caller-chosen segment such as a dictionary key, and points to ADR-020's amendments for that pass-through, segment truncation and the error cap; checked against `validation_error` and `_error_location` in `apps/api/src/roadmaps_api/errors.py` |
