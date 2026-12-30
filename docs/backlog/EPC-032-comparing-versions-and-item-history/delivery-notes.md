# EPC-032 delivery notes

What agents delivering or reviewing this epic's stories need; see `docs/AGENTS.md`.

- **What differs is worked out in one place**, `compareVersions`
  (`apps/editor/src/domain/roadmap/compare-versions.ts`). Its result is described in
  `STY-285`, _Contract for dependents_: read that before showing, counting or numbering a
  change, and extend the result rather than compare again in a component.
- **Test an English-only item in the Welsh interface.** Its texts have no Welsh entry in the
  result, and still count among the fields that are the same.
- **Take tag, organisation, family and category names from the comparison**, not from either
  version as read, or a rename between the two reads shows two names.
- `makeSnapshotDetail` (`apps/editor/src/domain/roadmap/testing/test-snapshot.ts`) makes a
  saved version for a test.
- **A comparison's page is described in `STY-278`**, _Contract for dependents_: where a new
  control goes, and the parts to reuse for a marked text or a field's name. `STY-286` has its
  two addresses, and the buttons that change the pair and leave.
- **Open each menu from the keyboard in a browser.** jsdom doesn't show focus left on the menu
  itself, with nothing highlighted, which an `aria-disabled` first item causes.
- `FakeApi.draftAhead("nhs-wales-app")` makes the published version and the latest draft
  differ in each kind of change to an item but a new order, for accessibility specs and
  screenshots.
- **Go to a change with `useChangeJump`**, which also knows the one the reader is at. Its
  targets, one for each change, are described in `STY-279`, _Contract for dependents_, and the
  steps and the count in `STY-287`'s.
- **Before and after's two sides are described in `STY-280`**, _Contract for dependents_: what one
  side shows, the room it needs, and how the reader and the keyboard keep their place when the
  layout changes. `useComparisonView` gives the `view` chosen and the `layout` that draws it, one
  of three.
- **A card that turns has both its versions on the page**, the one facing away hidden. In a test,
  read a card by role, or leave out what is `aria-hidden`: `getByText` finds either side.
- **Marked up and the cards that turn share `OneColumnComparison`**, and differ in their cards.
- **In a browser test, scroll only once the page is still.** Chromium ignores a wheel turned
  during a glide.
- **A history from the API is described in _Contract for dependents_**: an item's route, pages
  and changes in `STY-281`, and the product details' in `STY-288`.
- **The history panel is described in `STY-289`**, _Contract for dependents_: how a card opens an
  item's history or the product details', and how a page marks its versions. How the panel loads
  and moves focus is in `STY-282`, _Observations_.
- **Time a history read on an item with 1,000 saves**: a query for each change is quick on a
  test's few rows and takes seconds there.
- **A new read of `change_summaries` widens what a manual redaction must rewrite**: extend
  ADR-015 _STY-281_ and _STY-288 amendments_ to the rows it opens.
- **The tabs of a review, and what acts on its versions, are described in `STY-303`**, _Contract for
  dependents_. In a test, reach a page by its `tab`: its name is also a badge's and a heading's.
- **The reading bar, and how it takes the form that fits, are described in `STY-307`**, _Contract for
  dependents_. In jsdom it is always the full bar, unless a test gives it a `scrollWidth` wider than
  its room (`giveRoom`).
- **What stays on screen as a comparison or a full version scrolls is described in `STY-308`**,
  _Contract for dependents_. Nothing pins in jsdom, so check it in a browser: `[data-stuck]` marks
  what is pinned, and more than two is a fault. It replaces what `STY-278`, `STY-303` and `STY-307`
  say of `ComparisonBanner`'s `toolbar`, `FramedPaper`'s `tabs`, `slimContent` and who calls
  `useReadingBarRoom`.
