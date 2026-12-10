# Testing standards

Shared reference for delivery agents writing tests and for `.agents/skills/test-review/SKILL.md`
auditing tests in a diff. Each app's `AGENTS.md` names its specific seams and what earns an
E2E test; this file holds the repository-wide bar for whether a test earns its keep.

## Core principles

- **One seam, lowest that holds the rule.** Assert a rule's cases once at the lowest layer
  that can see them, with one wiring test at each seam above. Do not repeat unit or
  component assertions in Playwright E2E specs, or browser assertions in jsdom.
- **Table-driven for data variants.** Cases that differ only in input/output data and take
  no new code branch belong in one parameterised table (`it.each` / `@pytest.mark.parametrize`),
  not separate tests.
- **Our own logic only.** Rely on built-in framework, database (`CHECK`, `NOT NULL`,
  `UNIQUE`, foreign keys), Pydantic field bounds, library, and Terraform mechanics — except
  where an ADR explicitly requires a runtime proof (such as RLS enforcement or a retired
  name staying reserved) or a production-refusal guard.
- **Assert invariants and behaviour, not implementation or config copies.** Check observable
  outcomes, roles, names, and contracts — never CSS class strings, internal call counts,
  reordered workflow `needs`, named CLI flags, renamed jobs, or markup/fixture snapshots
  that break on a semantically identical rewrite.
- **Hold test doubles through callers or shared contracts.** Never write isolated self-tests
  of fakes, test doubles, or test helpers (outside the negative probe of a security or
  deploy detector). A `RoadmapRepository` implementation is held through its shared contract.
- **No external-tool or real-service fakes.** Do not write stdlib mock-patch suites or fakes
  that model a container lifecycle, failure matrix, cloud API, or a service's rules
  (validation, authorisation, idempotency, merge) that this repository owns and CI already
  runs for real.
- **Every guard test must discriminate.** A test claiming to guard a security, isolation,
  data-loss, or deploy branch must go _red_ when that branch is broken or removed.

## Build, CI, lint, and local-script test bar

Tests of build checks, CI helpers, lint rules, and local developer or agent scripts earn
their keep **only** when a silent bug crosses a **security**, **isolation**, **data-loss**,
**silent-skip**, or **deploy** boundary, or when a custom check/detector this repository
wrote could fail silently.

### Earns its keep

- **Trust and isolation boundaries**: untrusted-checkout boundaries in hooks/preflight,
  read-only API guards, comment/input sanitisation, cross-worktree slot/port/database
  isolation, and loopback-only publishing.
- **Silent data-loss or corruption guards**: retention of a slot or database when removal
  fails or a client/port is active, locking/concurrency races on shared state, and
  silent-skip guards in CI gates (staged/untracked files, fail-continues, occupied ports).
- **Custom checks and ADR-backed wiring**: one passing case and one negative probe per rule,
  sharing one runner boot across a fixture table; add extra table rows only for distinct
  spellings a custom matcher must catch.

### Does not earn its keep (delete or do not write)

- **Non-product skill-script test suites** (e.g. helper scripts for drafting prototypes or
  summarising logs) — never run them in CI.
- **CLI typo, usage, or advisory-message wording tests** where a bad value already fails
  loudly or carries no security, data-loss, or deploy effect.
- **Stdout banner mirrors, dry-run text copies, or config copies** that merely restate the
  script or manifest.
- **Heavy harness bloat**: multi-round fork loops, source-mutating `.replace()` probes, or
  scaffolding that models an external tool's behaviour when a real check or observed run
  evidences it (`implement-story`'s `references/validation.md`).
- **Values with no behaviour of their own** (retry counts, chunk groups, CI job graphs):
  evidence these with an observed run in the record's Delivery section, not a test restating
  the value.

## Playwright E2E bar

- Hold only what jsdom cannot see (real browser layout, focus, scrolling, CSS/theme
  rendering, CSP/Trusted Types, real HTTP/cookie/redirect flows).
- Vary one axis at a time (viewport, theme, language) only where that axis can fail alone;
  avoid Cartesian cross-products and cosmetic geometry assertions.
- Never add fixed pauses (`waitForTimeout`, `sleep`) where an event, locator, or fake clock
  fits.
