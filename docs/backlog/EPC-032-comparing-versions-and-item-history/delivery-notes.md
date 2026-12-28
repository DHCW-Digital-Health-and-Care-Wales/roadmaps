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
