# CHO-080: A tenant list's name holds no character that cannot be seen

- **Status**: Needs grilling — raised by `CHO-077`'s security review (2026-12-07)
- **Type**: Chore
- **Area**: API + Domain
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [CHO-077](../_archive/chores/CHO-077-collapse-internal-whitespace-on-family-and-list-names.md) (Done)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet, ADR-017 §The contract with the editor
- **Suggested model**: Sonnet — one wire validator beside `wire.ListNameValue`, its tests, and the editor's check if the owner wants it there too
- **Delivered**: _(PR link in merge history)_

## Summary

`CHO-077` made `wire.ListNameValue` the one rule for a tenant list's name: storable, then
trimmed with each inner run of white space one space, then bounded. It keeps any
character that is not ECMAScript white space, as the request text and tag rules before
it do, so a name may hold a control character (U+0001), a zero-width space (U+200B), a
soft hyphen (U+00AD) or a bidirectional override (U+202E), or consist only of such
characters. Two names that differ only by one look alike but are kept apart by
`lower(btrim(name_en))`. The editor's form reports a name that differs from another only
by such characters as taken, since `nameKey` keeps only letters and digits, but it sends
a name made only of them, which `nameKey` matches by its trimmed text instead. Since future category and organisation write routes inherit
`ListNameValue`, done is the owner's answer on whether a list's name refuses such
characters, and that rule built where the answer puts it.

## Measurement

At `f172066c` (the `CHO-077` head), probing `CreateFamilyRequest` directly:

| Area                                                  | Measurement                                                                                                                  | Verdict      |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `apps/api/src/roadmaps_api/wire.py` (`ListNameValue`) | A name of only U+200B, U+0085 or U+0001 is accepted as non-blank; U+202E and U+00AD are kept in place                        | To decide    |
| `apps/editor/src/domain/roadmap/family-changes.ts`    | `checkFamilyInput` keeps them too; `nameKey` treats a name differing only by them as taken, but not a name made only of them | Partly holds |

## Acceptance criteria

### S1: A list's name with a character that cannot be seen is refused (if Q1 says refuse)

**Given** a `lists:edit` holder sending `POST /families` or `PATCH /families/{familyId}`
(and, when their routes land, a category's or an organisation's name)
**When** the name holds a character Q1 refuses
**Then** the API answers `422 request.invalid` at the name's location with its own error
type, echoing nothing, and the editor's family form refuses the same name before sending

## Open questions

- **Q1**: Should a tenant list's name (and a tag's) refuse control characters (`Cc`),
  format characters (`Cf`) or both, at `ListNameValue` and in the editor's check, or keep
  them as sent? Recommendation: refuse `Cc` other than the white space already collapsed,
  and `Cf`, with a new `422` error type, in both the API and the editor.

## Decisions

## Out of scope

- Backfilling stored names.
