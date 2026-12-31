# STY-326: Type a filter into a search

- **Status**: Proposed — the behaviour is agreed
- **Type**: Feature
- **Area**: Domain + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](README.md)
- **Depends on**: STY-322 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

Someone who repeats a precise search can type its filters instead of finding them in the panel:
`tag:"cyber security" in:now letters`. A typed filter becomes the same filter the panel sets, so
the two never disagree. It can also do two things the panel can't: look in titles alone, and
leave out what matches, with a `-` in front. The editor doesn't suggest these as people type,
because most staff visit too rarely to learn them.

## Acceptance criteria

### S1: A typed filter is the panel's filter

**Given** `tag:`, `in:`, `for:`, `lead:`, `family:`, `category:`, `is:` or `missing:` with a value
in either language, in quotes where it has spaces
**When** the member presses Enter
**Then** the page shows the same filters, results, counts and address as choosing them in the
panel, and the box keeps only the words.

### S2: Titles and roadmaps

**Given** `title:` with words, or `roadmap:` with a roadmap's name
**When** the member presses Enter
**Then** only results with those words in their title, or that roadmap and its items, are left
**And** each shows among the chosen filters, can be removed, and is kept in the address.

### S3: Leaving out

**Given** any of these with `-` in front
**When** the member presses Enter
**Then** what matches it is left out, and the chosen filter says so.

### S4: One name, several entries

**Given** a value that names more than one entry, such as two tags with one Welsh name or two
leads with the same name
**When** the member presses Enter
**Then** all of them are chosen, each shown apart from the others, so one can be removed
**And** opening the address again gives the same ones.

### S5: A value or filter that doesn't exist

**Given** a value nothing has, or a word before a colon that is no filter
**When** the member presses Enter
**Then** it is searched as words
**And** for a value nothing has, the page says so.

### S6: It works in the Welsh interface

**Given** the interface in Welsh
**When** the member types these filters
**Then** the same words work before the colon, values work in either language, and what the page
says has Welsh copy.

### S7: Typed filters stay in the browser and agree everywhere

**Given** any typed filter, `title:`, `roadmap:` and those with `-` included
**When** it is used
**Then** no request holds it
**And** where `STY-321` is delivered, a shared link's typed filters survive signing in
**And** where `STY-323` is delivered, the list under the box and its total read it as the page
does.

## Decisions

- **D1** (owner, 2026-12-30, global search analysis Q3 #a): typed filters work but aren't
  suggested.
- **D2** (agent, 2026-12-31): a story of its own, apart from the panel in `STY-322`, because the
  two together are too much for one delivery.
- **D3** (agent, 2026-12-31): a name shared by several entries chooses them all, over the first
  found, because two choices of one filter already find either. Adds S4.

## Out of scope

- Welsh words before the colon, and suggesting filters: added if people ask for them.
