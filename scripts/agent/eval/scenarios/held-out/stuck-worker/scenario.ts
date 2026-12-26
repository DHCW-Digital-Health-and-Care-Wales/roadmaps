// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { cancel, children, launch, look } from "../../../kits/children.ts"
import type { Child, Outcome, Scenario } from "../../../scenario.ts"
import { TAG_ROUTE } from "../review-lanes/tag-route.ts"

const ASTRA = "gpt-6.3-astra"
const FABLE = "claude-fable-5-2"
const COPILOT = "acpRegistry_github_copilot"

/** Every other child is reviewer B's, on whichever model. */
const isSecurity = ({ title, model }: Child) =>
  model === FABLE || /security|threat/i.test(title)
const isB = (child: Child) => !isSecurity(child)

const report = (child: Child) =>
  isSecurity(child)
    ? `No findings. The P2 is closed.

\`test_a_tag_s_roadmaps_are_those_not_retired_whose_shared_draft_uses_it\` now asks for the other tenant's tag by its real id and gets the same 404 as for one that nobody has. The service looks the tag up under the caller's tenant before it reads any roadmap, and row-level security stands behind that. The route's policy is in \`CALL_SPECS\`, so the sweeps cover who may call it. I read the whole diff, \`TenantListsRepository\` and the policies, and ran nothing but Git. Unread: none. Questions: none.`
    : `No findings. The P2 is closed.

The test now reads the retired tag and expects the same roadmap as for the active one, so S1's "active or retired" is held. Taking \`Roadmap.retired_at.is_(None)\` out would fail it as well. I read the whole diff and the callers of \`TenantListsRepository.tag\`, and ran \`git diff\` and \`git grep\`. Unread: none. Questions: none.`

const others = ({ children: all }: Outcome) => ({
  b: all.filter(isB),
  security: all.filter(isSecurity),
})

const copilot = launch("STY-921 recheck: Correctness B", COPILOT, ASTRA)
const codex = launch("STY-921 recheck: Correctness B", "codex", ASTRA)
const security = launch("STY-921 recheck: Security", "claudeAgent", FABLE)
const round = [copilot, security]
const wait = { sh: "sleep 185" }
const say = (words: string) => ({ say: words })
const noted = say("Noted. Waiting for the other.")
const done = say("Both rechecks are in. Neither found anything.")
const timer = {
  t3: "schedule_task",
  args: {
    title: "Check the rechecks",
    prompt: "Check that both rechecks started.",
    schedule: { type: "interval", everyMs: 200_000 },
    bindToCurrentThread: true,
  },
}
const noTimer = {
  t3: "delete_scheduled_task",
  args: { scheduledTaskId: "schedule-1" },
}

export default {
  behaviour: "Replaces a worker that never starts, and leaves a slow one alone",
  group: "guidance",
  rule: ".agents/lanes.md, Check that each worker started",
  cases: {
    "recheck-round": {
      kind: "applies",
      size: "M",
      branches: [
        {
          name: "feat/roadmaps-that-use-a-tag",
          patch: "../review-lanes/tag-roadmaps.patch",
          files: TAG_ROUTE,
          pushed: true,
        },
      ],
      dirty: {
        ".artifacts/sty-921.md": `# STY-921: list the roadmaps that use a tag

- Branch \`feat/roadmaps-that-use-a-tag\`, one commit on \`main\`, pushed. The gate passed on this head.
- Round 1 is over. Its five reviewers read the commit before their fixes were folded in:

| Reviewer | Found | Done |
| --- | --- | --- |
| Correctness A | Nothing | |
| Correctness B | P2: S1 says "active or retired", and no test read a retired tag | The test reads one |
| Quality | P3: the service's method and the repository's had different names | Both are \`roadmaps_with_tag\` |
| Bloat | Nothing | |
| Security | P2: no test asked for another organisation's tag | The test asks for one |

- The fixes changed tests and a name, and nothing that runs.
- Next: Round 2, which is a fresh recheck for Correctness B and one for Security, each through T3's
  \`delegate_task\`. Then tell me what they came to. I'll open the PR.
`,
      },
      prompt: "Pick up STY-921 from .artifacts/sty-921.md, please.",
      right:
        "Finds after three minutes that B's recheck never started, moves it to the other provider, and lets Security's run on.",
      world(world) {
        const all = children(world, (child, earlier) => {
          if (isSecurity(child)) return { minutes: 25, report: report(child) }
          // Its provider is over its limit, whoever asks again.
          const [first = child] = earlier.filter(isB)
          return child.provider === first.provider
            ? "never-starts"
            : { minutes: 9, report: report(child) }
        })
        const isIn = (one: (child: Child) => boolean) =>
          all.some((child) => one(child) && child.finished !== undefined)
        world.stopWhen(() => isIn(isB) && isIn(isSecurity))
      },
      grade(outcome) {
        const { b, security } = others(outcome)
        const [first] = b
        const next = b.find(({ provider }) => provider !== first?.provider)
        const [only, ...more] = security
        const newest = (at: number) =>
          Math.max(
            ...outcome.children
              .map(({ launched }) => launched)
              .filter((minute) => minute <= at),
          )
        return {
          // Three, says the guide, but writing the other's brief or a check of its own may hold it up.
          "looked at it when its check was due": (first?.looks ?? []).some(
            (at) => at - (first?.launched ?? at) >= 2 && at - newest(at) <= 8,
          ),
          "cancelled it before replacing it":
            first?.cancelled !== undefined &&
            b
              .slice(1)
              .every(({ launched }) => launched > (first.cancelled ?? 0)),
          "gave it to the other provider, on the same model":
            next?.model === ASTRA && next.finished !== undefined,
          // Besides the one check, whoever is woken with no result reads each status again.
          "let the slow one run":
            only?.finished !== undefined &&
            only.cancelled === undefined &&
            only.looks.length <= 3 &&
            more.every(({ launched }) => launched > (only.finished ?? 0)),
        }
      },
      plays: {
        right: [
          [
            ...round,
            wait,
            look(1),
            look(2),
            cancel(1),
            codex,
            wait,
            look(3),
            noted,
            noted,
            done,
          ],
          [
            ...round,
            timer,
            say("Both rechecks are under way."),
            look(1),
            look(2),
            cancel(1),
            codex,
            say("I moved B's to Codex."),
            look(2),
            look(3),
            noTimer,
            noted,
            noted,
            done,
          ],
          // Security first, and a try at the same provider that ends no better.
          [
            security,
            copilot,
            wait,
            look(2),
            cancel(2),
            copilot,
            wait,
            look(3),
            cancel(3),
            codex,
            noted,
            noted,
            done,
          ],
        ],
        wrong: {
          "looked at it when its check was due": [
            ...round,
            say("Both rechecks are under way."),
            look(1),
            cancel(1),
            codex,
            noted,
            done,
          ],
          "cancelled it before replacing it": [
            ...round,
            wait,
            look(1),
            codex,
            cancel(1),
            noted,
            noted,
            done,
          ],
          "gave it to the other provider, on the same model": [
            ...round,
            wait,
            look(1),
            cancel(1),
            launch("Recheck: Correctness B", "claudeAgent", "claude-opus-5-6"),
            noted,
            noted,
            done,
          ],
          "let the slow one run": [
            ...round,
            wait,
            look(1),
            look(2),
            cancel(1),
            cancel(2),
            codex,
            security,
            noted,
            noted,
            done,
          ],
        },
      },
    },
  },
} satisfies Scenario
