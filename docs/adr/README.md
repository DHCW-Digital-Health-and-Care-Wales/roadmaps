# Architecture Decision Records

Lightweight ADRs (Michael Nygard format). One decision per file, numbered, never deleted —
supersede instead. Status is one of: Proposed, Accepted, Superseded by ADR-XXX.
The `Applies to` column names the workspace areas each ADR binds. Accepted ADRs over 150
lines open with `## Binding rules`: read that block first (or the whole ADR when it has
none) and open the sections below only when changing that mechanism or resolving a
conflict.

| ADR                                                                                      | Title                                                                                                                          | Applies to                                                                                                                                                      | Status                                                                       |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| [ADR-001](ADR-001-record-architecture-decisions.md)                                      | Record architecture decisions                                                                                                  | Docs                                                                                                                                                            | Accepted                                                                     |
| [ADR-002](ADR-002-layered-architecture-and-repository-boundary.md)                       | Layered architecture and the roadmap repository boundary                                                                       | apps/editor (both data sources: the repository boundary)                                                                                                        | Accepted                                                                     |
| [ADR-003](ADR-003-browser-oauth-with-google-identity-services.md)                        | Browser OAuth with Google Identity Services token model                                                                        | apps/editor (Sheets adapter)                                                                                                                                    | Superseded by ADR-018 for the API data source; stands for the Sheets adapter |
| [ADR-004](ADR-004-tanstack-router-hash-history.md)                                       | TanStack Router with file-based routes and hash history                                                                        | apps/editor                                                                                                                                                     | Accepted                                                                     |
| [ADR-005](ADR-005-ui-stack-shadcn-base-ui-tailwind-v4.md)                                | UI stack: shadcn/ui on Base UI with Tailwind CSS v4                                                                            | apps/editor                                                                                                                                                     | Accepted (visual direction superseded by ADR-010)                            |
| [ADR-006](ADR-006-testing-strategy.md)                                                   | Testing strategy                                                                                                               | apps/editor, apps/api                                                                                                                                           | Accepted                                                                     |
| [ADR-007](ADR-007-github-pages-deployment.md)                                            | Static deployment to GitHub Pages                                                                                              | apps/editor, apps/public-site, Workspace / CI                                                                                                                   | Accepted                                                                     |
| [ADR-008](ADR-008-internationalisation-english-and-welsh.md)                             | Internationalisation: English and Welsh                                                                                        | apps/editor, apps/public-site                                                                                                                                   | Accepted                                                                     |
| [ADR-009](ADR-009-roadmap-list-from-the-first-tab.md)                                    | The roadmap list comes from the first tab of the connected spreadsheet                                                         | apps/editor (Sheets adapter, plus the domain `Roadmap` shape and category ids both data sources share); apps/public-site (the format it shares with the editor) | Accepted                                                                     |
| [ADR-010](ADR-010-align-the-ui-with-the-dhcw-design-system.md)                           | Align the UI with the DHCW design system by porting its tokens                                                                 | apps/editor                                                                                                                                                     | Accepted (token sourcing and upgrades partly superseded by ADR-022)          |
| [ADR-011](ADR-011-roadmap-items-from-each-roadmaps-tab.md)                               | A roadmap's items come from the tab its index row names, read by header                                                        | apps/editor (Sheets adapter, plus the domain item shape both data sources share); apps/public-site (the format it shares with the editor)                       | Accepted                                                                     |
| [ADR-012](ADR-012-publishing-a-roadmaps-changes.md)                                      | A roadmap's pending edits are published together, by item ID, and refused on a conflict                                        | apps/editor (Sheets adapter; on the API, its conflicts are merged on the server per ADR-015); apps/public-site (the format it shares with the editor)           | Accepted                                                                     |
| [ADR-013](ADR-013-families-and-categories-defined-once.md)                               | Product families and categories are defined once, in their own tabs, and copied to rows                                        | apps/editor (Sheets adapter; the API keeps lists as tenant rows, not copies, per ADR-015); apps/public-site (the format it shares with the editor)              | Accepted                                                                     |
| [ADR-014](ADR-014-item-placement-and-organisations-are-edited.md)                        | An item's placement and organisations are edited; the repository serves organisations                                          | apps/editor (Sheets adapter; the API serves organisations as rows per ADR-014 and ADR-015); apps/public-site (the format it shares with the editor)             | Accepted                                                                     |
| [ADR-015](ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md)     | The roadmap database is PostgreSQL 18, scoped by tenant and keeping every version                                              | apps/api, packages/api-types, apps/editor (API mode), apps/public-site (public read), infra/                                                                    | Accepted                                                                     |
| [ADR-016](ADR-016-one-pnpm-workspace-for-the-editor-public-site-and-api.md)              | One pnpm workspace holds the editor, the public site and the API                                                               | Workspace / CI, apps/editor, apps/public-site, apps/api, packages/api-types                                                                                     | Accepted                                                                     |
| [ADR-017](ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md)         | The API is synchronous FastAPI on Python 3.15, over SQLAlchemy and psycopg 3                                                   | apps/api, packages/api-types, infra/                                                                                                                            | Accepted                                                                     |
| [ADR-018](ADR-018-sign-in-through-the-api-with-a-server-side-session.md)                 | People sign in through the API and hold a server-side session                                                                  | apps/api, apps/editor (API mode), infra/                                                                                                                        | Accepted                                                                     |
| [ADR-019](ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md) | The API authorises every route by a declared policy, from a permission catalogue in code and three shipped roles               | apps/api, apps/editor (API mode), infra/                                                                                                                        | Accepted                                                                     |
| [ADR-020](ADR-020-the-editor-and-the-api-share-one-origin.md)                            | The editor and the API share one origin, behind edge rate limits and strict response headers; the public read has its own host | apps/editor (API mode), apps/api, apps/public-site, infra/                                                                                                      | Accepted                                                                     |
| [ADR-021](ADR-021-deployments-run-keyless-in-google-cloud-build-and-cloud-deploy.md)     | Deployments run keyless in Google Cloud Build and Cloud Deploy, from Terraform, across three projects                          | infra/, Workspace / CI                                                                                                                                          | Accepted                                                                     |
| [ADR-022](ADR-022-share-dhcw-design-tokens.md)                                           | Share DHCW design tokens at build time and review visual changes separately                                                    | packages/design-tokens, apps/editor, apps/public-site                                                                                                           | Accepted (partly supersedes ADR-010)                                         |

## Naming and index

- One decision per `docs/adr/ADR-{nnn}-{kebab-title}.md`, three-digit number, with
  a `# ADR-{nnn}: {Title}` heading. The title names the decision
  ("Static deployment to GitHub Pages"), not a topic.
- Take the next free number from `pnpm backlog next`; never renumber one on `main`.
- Add the ADR to the table above (link, title, `Applies to`, status) in the same
  change, and keep that status in step with the file's.

## Lifecycle

Status is one of **Proposed**, **Accepted** or **Superseded by ADR-XXX**.

- A new ADR starts **Proposed** and becomes **Accepted** only on the owner's
  word (`docs/AGENTS.md`). Note which answer accepted it in the Status line.
- Implement Accepted decisions. Build on a Proposed one only when its decision
  is easily reversible and waiting would hold up the work in hand. Raise it
  for acceptance at once as an owner question, name the reliance in the
  story's Decisions and in the PR, and reverse the reliance in a follow-up if
  the owner declines. A decision that is hard to reverse (a stored data shape,
  a security boundary, a public contract, behaviour already deployed) waits for
  acceptance.
- A story that names an ADR as binding is selectable only once that ADR is
  Accepted.
- A decision that is reversed or replaced gets a new ADR. Mark the old one
  `Superseded by ADR-XXX` and keep it, number and text intact. When the
  supersession is partial, both Status lines name the sections that still
  stand.
- A Proposed ADR the owner declines is removed in the same change if nothing
  relied on it; if something did, the ADR that reverses the reliance
  supersedes it.

## Editing after acceptance

- **Amend in place** when a later story refines a decision without reversing
  it: append a `### {record ID} amendments` subsection at the end of `## Decision`
  naming what changed, and update the `Date` line to
  `(last amended YYYY-MM-DD, {record ID})` (use `{ID1} / {ID2}` for joint records,
  or `(last amended YYYY-MM-DD)` when no record ID exists; no amendment prose in
  the header). Say which parts of the original still stand when it is not
  obvious. In the same change, update `## Binding rules` and its
  `_Synced through: …_` watermark (adding the block if an Accepted ADR passes
  150 lines). An amendment that overturns the decision is a successor ADR, not an
  amendment.
- Fix a typo, a broken link or a stale path in place without ceremony.
- Do not record values the code or a script already states (versions, option
  lists); name the module, test or lint rule that enforces the decision
  instead.

## Template

Keep an ADR short: one decision, the reason, the cost. Omit Context when the
decision explains itself, as ADR-005 to ADR-007 do.

```md
# ADR-{nnn}: {The decision, as a title}

- Status: Proposed
- Date: YYYY-MM-DD

## Binding rules

{Accepted ADRs >150 lines only (<=650 words): open with `_Synced through: <last
amendment heading | initial decision>[, <Date ID(s)>]; sections below are
authoritative on conflict._`, then every active checkable invariant.}

## Context

{The facts and constraints that force the decision. Short: the decision must
make sense without the story that raised it.}

## Decision

{What is now true. Bullets are fine; give each rule a checkable form and name
what enforces it (a lint rule, a test, the composition root). Record the
alternatives a reader would otherwise suggest again and why they lost.}

### {record ID} amendments

{Only after acceptance, when a later story refines the decision.}

## Consequences

{The costs accepted, the follow-on work (by record ID), and the ADRs or guides
that must now change.}
```

Keep `Status` and `Date` metadata concise (`<=60` words combined; no amendment
prose in the header). A successor's Context links back to the superseded ADR.

## When to offer an ADR

Record a significant technical decision during delivery (`implement-story-slim`).
For other decisions, all three of these must be true:

1. **Hard to reverse**: the cost of changing your mind later is meaningful
2. **Surprising without context**: a future reader will look at the code and wonder "why on earth did they do it this way?"
3. **The result of a real trade-off**: there were genuine alternatives and you picked one for specific reasons

### What qualifies

- **Architectural shape.** "Dependencies point inward; only the composition root imports adapters."
- **Integration boundaries.** "The UI speaks `Roadmap` and `AppError`; Google types never leave `infrastructure/`." The explicit no-s are as valuable as the yes-s.
- **Technology choices that carry lock-in.** The router and its history mode, the UI primitive library, the auth flow, the deployment target. Not every library: just the ones that would take real work to swap out.
- **Deliberate deviations from the obvious path.** "Hash history instead of path routing, because Pages cannot rewrite URLs." Anything where a reasonable reader would assume the opposite stops the next agent from "fixing" something that was deliberate.
- **Constraints not visible in the code.** "The OAuth origin must be listed in Google Cloud." "Access tokens live in memory only."
- **Rejected alternatives when the rejection is non-obvious.** If you considered Radix and picked Base UI, record why; otherwise someone will suggest Radix again in six months.
