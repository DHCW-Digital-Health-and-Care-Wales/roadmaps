# AGENTS.md — DHCW Roadmaps

Rules for every agent. **Read first:** `AGENTS.md` along each changed path's ancestry
(plus affected callers and tests), each binding ADR's `## Binding rules` (or full ADR if
absent; `docs/adr/README.md`), and each referenced analysis's `## Settled design` (or
relevant section if absent; `docs/analysis/README.md`). **Consult on demand** (by
section): `docs/GLOSSARY.md`, personas, pattern catalogues, and full ADR/analysis bodies
when changing a mechanism or resolving a conflict.

## Choosing a workflow

Use the slim workflow by default. An explicit request for the full workflow or a
full (non-`-slim`) skill applies to that task and its delegated work. Honour the
same choice in briefs and handoffs.

In the slim workflow, use the matching `-slim` skill or
`docs/operations/<name>-slim.md` wherever one exists (including when a guide
names the full skill or an `implement-story` or `orchestrate` reference), and
follow only that workflow version (a code comment or guide naming a specific
format or convention in a full skill may still be consulted for that fact). In a
full workflow, use the non-`-slim` skill and full guide instead
(`.agents/skills/<name>/SKILL.md`, `.agents/skills/implement-story/references/`,
`.agents/skills/orchestrate/references/`, or `docs/operations/<name>.md`;
`bloat-review-slim` applies in both). Keep all other guidance, model lanes and
permissions unchanged.

## What this is

One pnpm workspace (ADR-016) for Digital Health and Care Wales (DHCW). **Product Leads**
manage the **public roadmaps** of the products they lead in the Roadmap Editor, used
only by DHCW staff. A **separate app, the public site**, reads the same shared data
source and shows the roadmaps to the public, so what a Product Lead publishes goes
public through it. The data source's format is a contract with the public site: any change to
what is written, or how, is stated in its record and its PR (`README.md`, _What the editor
writes_).

API mode holds no production data until the `dhcw` tenant is created (ADR-017, _Pre-launch
migration amendments_), so until then propose the clean design there, with no data
migration, backwards compatibility or staged rollout. The contract above still holds.

| Area                                         | Its guide                                                                                      |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `apps/editor/`                               | `apps/editor/AGENTS.md`, with `apps/typescript-react-conventions.md`                           |
| `apps/public-site/`                          | `apps/public-site/AGENTS.md`, with `apps/typescript-react-conventions.md`                      |
| `apps/api/`                                  | `apps/api/AGENTS.md`                                                                           |
| `packages/api-types/`                        | `apps/api/AGENTS.md`, _The contract_                                                           |
| `infra/`, `Dockerfile`, `scripts/container/` | `infra/AGENTS.md`                                                                              |
| `docs/`                                      | `docs/AGENTS.md`                                                                               |
| `.agents/`, `.claude/`                       | The `writing-for-agents-slim` skill and `docs/operations/authoring-agent-instructions-slim.md` |
| Anything else                                | This file                                                                                      |

## Commands

- Run the workspace's scripts from the root: a script for one app or the root
  package carries its prefix (`pnpm editor:dev`, `pnpm repo:test`), and `lint`,
  `typecheck`, `test`, `build`, `format:check` and `test:docs` run across the
  workspace, as `pnpm knip` (unused files, exports and dependencies) does from the
  root alone. Each app's guide gives its preconditions.
- Before a PR, run the checks `docs/operations/validation-slim.md` sets
  for the kind of change.
- In a shared checkout, or a scratch directory whose `node_modules` links to it, run
  binaries from the `node_modules/.bin/` of the package that declares them (the editor's
  in `apps/editor/`): `pnpm exec` there can reinstall and prune the shared `node_modules`.
- Stop a process by its PID or port (`fuser -k <port>/tcp`), never by a name pattern:
  worktrees share one host, and a pattern kill stops their servers too. Stop a port a
  container publishes through Docker instead (the slot's database: `pnpm api:db:down`;
  another: `docker ps --filter publish=<port>`, then `docker stop`), since on rootless
  Docker its listener is the process that runs every worktree's containers.

## Working conventions

- Use the existing isolated checkout and preserve unrelated work; create a
  worktree only when asked. Start a session with `pnpm agent:preflight`
  (`pnpm agent:preflight --bootstrap` in a cloud session) unless your runtime's
  session-start hook already ran it or you are a read-only reviewer or worker in
  a shared checkout.
- Ask the user questions in plain chat text (numbered when there are several, with your
  recommended answer marked), never through a structured question tool.
- Within a task's scope, prefer the cleaner structure (refactor, rename, extract) over
  the smallest diff. Leave each touched file tidier, in proportion; record any other
  actionable finding in the backlog (`docs/AGENTS.md`), since a PR note is not a record.
- Follow `docs/operations/testing-standards-slim.md` for what earns a test and where
  it lives; each app's guide names its seams and what earns an E2E test.

## Delivery

- Deliver a story, defect or chore with the `implement-story-slim` skill, several with
  `orchestrate-slim`; any other change that ends in a PR follows `implement-story-slim`
  through review and a PR. Read `docs/operations/delegation-slim.md` before delegating
  any work; it sets the review lanes and rounds each PR takes.
- Invoking `orchestrate-slim` (or `orchestrate`) is the user's request for the new
  top-level thread it starts per item, overriding runtime guidance to start threads only
  when asked.
- A PR is raised and left for the owner; babysit it only when asked. Merge only a PR
  the owner authorised, through the owner's bypass, once _CI result_ has passed on the
  head you inspected (`docs/operations/pr-watch-slim.md`).
- Rulesets, branch protections and repository settings are owner steps: never change
  them.
- One authorisation stands, unless the owner says otherwise: the session that raised a PR
  whose every file is a run summary (`docs/analysis/delivery-runs/YYYY-MM-DD-<slug>.md`)
  merges it once its reviews and CI pass. No other record or guide qualifies.
- A change to visible UI publishes before/after screenshots
  (`docs/operations/screenshots-slim.md`).
- What a delivery learned goes to its narrowest home
  (`docs/operations/authoring-agent-instructions-slim.md`); its history goes in the
  record's Delivery section. This file holds only rules that recur across most work.
- Stories, chores, defects, epics, ADRs and analyses follow `docs/AGENTS.md`. Before
  editing an agent guide, a skill or an agent definition, read the
  `writing-for-agents-slim` skill and
  `docs/operations/authoring-agent-instructions-slim.md`.
- Skills live in `.agents/skills/` (`.claude/skills` links to it); if your runtime's
  catalogue lacks one, read its `SKILL.md`. `.agents/roles/` holds the briefs for
  fresh reviewers and workers, and `.agents/lanes.md` the model each runs on.
