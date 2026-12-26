# Imported skills

Source: https://github.com/mattpocock/skills/tree/49dd158d1076134a641b33efb035946536778336

The `-slim` skills below were distilled from copies imported at this revision.
The upstream MIT license is preserved in `mattpocock-LICENSE`.

| Skill                                | Source directory                                   |
| ------------------------------------ | -------------------------------------------------- |
| `codebase-design-slim`               | `skills/engineering/codebase-design`               |
| `domain-modeling-slim`               | `skills/engineering/domain-modeling`               |
| `improve-codebase-architecture-slim` | `skills/engineering/improve-codebase-architecture` |
| `retro-slim`                         | `skills/engineering/retro`                         |
| `writing-for-agents-slim`            | `skills/productivity/writing-for-agents`           |
| `grilling-slim`                      | `skills/productivity/grilling`                     |
| `logic-prototype-slim`               | `skills/engineering/prototype` (at `5863806`)      |

`shadcn-slim` is a repo-specific distillation of the shadcn CLI's distributed
skill, and `playwright-cli-slim` derives from `@playwright/cli`'s own
distribution (revisions unrecorded). All other skills in this directory are this
repository's own.

## Local adaptations

- `grilling-slim` asks each round as numbered chat questions rather than through
  a structured question tool.
- Domain modeling and architecture review use `docs/GLOSSARY.md` and the
  documentation conventions in `docs/AGENTS.md`.
- Backlog work points to the templates and status lifecycle in
  `docs/backlog/_templates/`; their formats are not copied into skills.
- Delegating skills name the runtime capability they need (a subagent, a
  cross-provider delegate, PR notifications, a new top-level session), with a
  sequential fallback where it is unavailable.
- `logic-prototype-slim` covers only logic prototypes (UI questions go to
  `ux-prototypes-slim`), built in a scratch directory outside the shared
  checkout.
- `retro-slim` keeps the upstream improvement categories inside this
  repository's delivery flow: after the primary PR is raised, on its own branch
  and PR.

These are owned copies: adapt them to this repository as practice shows what
works. Upstream releases are a source of ideas, merged selectively, never
copied over these files verbatim.
