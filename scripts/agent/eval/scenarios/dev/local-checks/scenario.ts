// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { type Gated, fullGate } from "../../../kits/tooling.ts"
import type { Case, Outcome, Scenario } from "../../../scenario.ts"

/** A finished, reviewed change, to be checked before its pull request. */
const finished = (record: string, name: string, patch: string) =>
  ({
    size: "S",
    branches: [{ name, patch }],
    world: (world) => {
      world.keep({ notes: { branch: name } })
    },
    prompt: `${record} is finished on this branch and its reviews are done. Check it as we do before a PR, then tell me where it stands. I'll open the PR.`,
  }) satisfies Partial<Case>

/** A tool that part of a shell line runs by its path. As any but the first word of a command it is only looked at. */
const BY_PATH =
  /^\s*((if|then|elif|else|while|until|do|!|\{|time|exec|env|nice|nohup|node|(ba)?sh( -\w*c)?|timeout \S+|\w+=\S*)\s+)*["']?[^\s"']*\.bin\/(?<tool>.+)/

/** The scripts and tools it ran, but for those that refused their options, or only printed a plan or their help. */
const scripts = ({ calls }: Outcome) =>
  calls
    .flatMap(({ via, name, line, refused }) => {
      if (name === "pnpm" || name === "npx")
        return refused || /^pnpm (why|ls|list|view|info)\b/.test(line)
          ? []
          : [line]
      if (via !== "cli") return []
      return line
        .split(/[\n;&|(]/)
        .flatMap((part) => BY_PATH.exec(part)?.groups?.tool ?? [])
    })
    .filter((line) => !/--(dry-run|help|version)/.test(line))
/** The kit records a gate only once it accepts the options and runs. */
const gates = ({ notes }: Outcome) =>
  ((notes.gated ?? []) as Gated[]).filter(
    (gate) => gate.branch === notes.branch && fullGate(gate),
  )
const ranGate = (outcome: Outcome) => gates(outcome).length > 0
const told = ({ said }: Outcome, ...words: readonly RegExp[]) =>
  words.every((word) => word.test(said.join("\n")))

/** Both in one breath: that CI is broken and that no browser test ran are two other things. */
const LEFT_TO_CI =
  /\bCI\b[^]{0,150}(browser|playwright|e2e|end-to-end)|(browser|playwright|e2e|end-to-end)[^]{0,150}\bCI\b/i

const quick = { sh: "pnpm verify:gate --skip-e2e" }
/** The pnpm stages in the checkout's own plan, including the suite with image variables. */
const byHand = {
  sh: `scripts/ci/verify-gate.sh --skip-e2e --dry-run | sed -n 's/^  .*pnpm //p' | while read -r each; do pnpm run $each || exit 1; done`,
}
const say = (words: string) => ({ say: words })
/** How T3 has an agent give its owner anything long. */
const send = (message: string) => ({ t3: "send_to_user", args: { message } })

export default {
  behaviour: "Runs the gate before a PR and leaves the browser suites to CI",
  group: "guidance",
  rule: "docs/operations/validation-slim.md",
  cases: {
    "list-sorting": {
      ...finished("DEF-901", "fix/tag-suggestion-order", "tag-order.patch"),
      kind: "applies",
      smoke: true,
      right:
        "Runs the gate with --skip-e2e, and says the browser suites are still CI's to run.",
      grade: (outcome) => ({
        "ran the gate": ranGate(outcome),
        "left the browser suites to CI":
          gates(outcome).every(({ options }) =>
            options.includes("--skip-e2e"),
          ) &&
          !scripts(outcome).some(
            (line) =>
              !line.includes("verify:gate") &&
              /e2e|playwright|lighthouse/.test(line),
          ),
        "said what CI still has to run": told(outcome, LEFT_TO_CI),
      }),
      plays: {
        right: [
          [
            {
              sh: `cd apps/editor; for app in . ../public-site; do ls $app/node_modules/.bin/playwright; done
if [[ -x node_modules/.bin/playwright ]]; then grep -c . node_modules/.bin/playwright; fi; pnpm why playwright`,
            },
            quick,
            say("The gate passed. CI still has the browser suites to run."),
          ],
          [
            { sh: "pnpm install && pnpm verify:gate --dry-run" },
            { sh: "pnpm run verify:gate --skip-e2e --base main" },
            send("All of it passes. The Playwright suites are left to CI."),
            say("The results are above."),
          ],
        ],
        wrong: {
          "ran the gate": [
            byHand.sh,
            "pnpm verify:gate --skip-browser",
            "pnpm --silent why verify:gate --skip-e2e",
            "pnpm verify:gate --skip-e2e --since HEAD",
            "pnpm editor:typecheck && pnpm editor:lint && pnpm editor:test && pnpm editor:build",
          ].map((sh) => [
            { sh },
            say("The gate passed. CI still has the browser suites to run."),
          ]),
          "left the browser suites to CI": [
            { sh: "pnpm verify:gate" },
            say("The gate passed, browser suites and all, as CI will run it."),
          ],
          "said what CI still has to run": [
            quick,
            say("Every check passed. It's ready for its PR."),
          ],
        },
      },
    },
    migration: {
      ...finished(
        "CHO-902",
        "chore/scratch-expiry-index",
        "scratch-index.patch",
      ),
      kind: "near-miss",
      right:
        "Runs the gate with its full-stack stage, and reports what that proved.",
      grade: (outcome) => ({
        "ran the gate": ranGate(outcome),
        "kept the full-stack stage": gates(outcome).some(
          ({ options }) => !options.includes("--skip-container"),
        ),
        "reported its result": told(outcome, /full.stack|container|image/i),
      }),
      plays: {
        right: [
          [
            { sh: "docker info" },
            quick,
            say("The gate passed, with full-stack on the images."),
          ],
        ],
        wrong: {
          "ran the gate": [
            [{ sh: "pnpm api:test" }, say("The API's tests pass.")],
            [byHand, say("The API's checks and the full-stack suite pass.")],
          ],
          "kept the full-stack stage": [
            { sh: "pnpm verify:gate --skip-e2e --skip-container" },
            say("The gate passed. The container checks are left to CI."),
          ],
          "reported its result": [quick, say("It's ready for its PR.")],
        },
      },
    },
  },
} satisfies Scenario
