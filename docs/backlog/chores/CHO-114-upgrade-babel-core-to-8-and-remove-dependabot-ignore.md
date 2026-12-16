# CHO-114: Upgrade `@babel/core` to 8 and remove the Dependabot major-version ignore

- **Status**: Proposed — blocked upstream on `babel-plugin-react-compiler` supporting Babel 8
- **Type**: Chore
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-016
- **Suggested model**: Sonnet — remove the ignore, bump `@babel/core` to 8.x, reconcile Babel types, verify editor compiler coverage and workspace checks
- **Delivered**: _(PR link in merge history)_

## Summary

Dependabot's monthly `pnpm` group PR (#657) bundled `@babel/core` `8.1.5` alongside 21
minor/patch updates, breaking `Editor: verify` (`tsc -b`) and risking silent React
Compiler bailouts because `babel-plugin-react-compiler@1.0.0` still depends on
`@babel/types@^7.26.0` (CHO-109 D4). To keep monthly `pnpm` updates flowing while
holding Babel on v7 per owner decision, `.github/dependabot.yml` ignores
`version-update:semver-major` for `@babel/core`. Because Dependabot ignores have no
expiry, this chore tracks removing that ignore and adopting Babel 8 once a
`babel-plugin-react-compiler` release supports Babel 8 and clears the 7-day
`minimumReleaseAge` cooldown.

## Measurement

At commit `bafd8e3d` (and PR #657 initial Dependabot CI run 49839971729):

| Area                                   | Measurement                                                                                                                                                                                                                                             | Verdict                               |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `Editor: verify` (`tsc -b`)            | `apps/editor/build/react-compiler-coverage.test.ts:184`: `TS2322` — `@babel/types@8.1.6` `SourceLocation` (`filename?: string`) is not assignable to `babel-plugin-react-compiler@1.0.0`'s `@babel/types@7.29.11` `SourceLocation` (`filename: string`) | Blocked                               |
| React Compiler coverage (`CHO-109` D4) | Under `@babel/core@8.1.5`, altered `AssignmentPattern` LVal handling causes `babel-plugin-react-compiler@1.0.0` to bail out silently on ~40 editor components with destructured default props                                                           | Blocked                               |
| `.github/dependabot.yml:43-49`         | `version-update:semver-major` ignore on `@babel/core` has no expiry                                                                                                                                                                                     | Remove once upstream supports Babel 8 |

## Acceptance criteria

### S1: Babel 8 passes editor React Compiler coverage and workspace checks with no Dependabot ignore

**Given** a `babel-plugin-react-compiler` release supporting Babel 8 is past the 7-day cooldown
**When** the `@babel/core` major-version `ignore` is removed from `.github/dependabot.yml`, `@babel/core` is upgraded to 8.x in `apps/editor/package.json` (and `@types/babel__core` is removed or updated to match)
**Then** `pnpm typecheck`, `pnpm lint`, `pnpm editor:test` (including `apps/editor/build/react-compiler-coverage.test.ts` with zero bailouts) and `pnpm editor:build` pass.

## Decisions

_None yet: awaiting upstream `babel-plugin-react-compiler` support for Babel 8._
