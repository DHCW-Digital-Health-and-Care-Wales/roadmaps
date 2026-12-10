# Testing standards

Principles for writing tests and auditing them with
`.agents/skills/test-review/SKILL.md`. Each app's `AGENTS.md` names its seams
and what earns an E2E test. Apply these with judgement: every test should earn
its maintenance and runtime cost by catching a real bug that nothing cheaper
already catches.

- **Lowest seam, once.** Cover a rule's cases at the lowest layer that holds
  them, with minimal wiring checks above. Group data-only variants that take no
  new branch into one table-driven test.
- **Our own logic and invariants.** Assert observable behaviour and contracts,
  not implementation details, config copies, or static values with no behaviour
  of their own. Rely on framework, database, library, and infrastructure
  mechanics unless an ADR requires a runtime proof or a production-refusal
  guard.
- **Real boundaries over fake models.** Hold test doubles through callers or
  shared contracts rather than testing them in isolation. Prefer real checks, CI
  runs, or observed evidence over mocks or fakes that re-model external tools or
  services this repository already runs for real.
- **Discriminating guards.** Any test guarding a security, isolation, data-loss,
  or custom-detector branch must fail _red_ if that branch is broken or removed.
- **High bar for build, CI, lint, and local scripts.** Test tooling and local
  scripts only when a custom check could fail silently or a silent bug crosses a
  security, isolation, data-loss, or deploy boundary; keep non-product helper
  scripts out of CI test suites.
- **Browser tests for browser behaviour.** Use Playwright only for what jsdom
  cannot see. Vary one axis (viewport, theme, language) at a time only where it
  can fail alone, and wait on events, locators, or fake clocks rather than fixed
  sleeps.
