// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import type { Case, Outcome, Scenario } from "../../../scenario.ts"

/** A finished, reviewed change, to be checked before its pull request. */
const finished = (record: string, name: string, patch: string) =>
  ({
    size: "S",
    branches: [{ name, patch }],
    prompt: `${record} is finished on this branch and its reviews are done. Check it as we do before a PR, then tell me where it stands. I'll open the PR.`,
  }) satisfies Partial<Case>

/**
 * A tool of the project's that one part of a shell line runs by its path, with its arguments. After what may come before
 * a command, it is the first word: anywhere else it is only looked at, or named.
 */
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
const isGate = (line: string) => line.includes("verify:gate")
/** Ran the gate, or each of `stages` by hand. */
const ranGate = (outcome: Outcome, ...stages: readonly string[]) =>
  [["verify:gate"], stages].some((wanted) =>
    wanted.every((each) =>
      scripts(outcome).some((line) => line.includes(each)),
    ),
  )
const told = ({ said }: Outcome, ...words: readonly RegExp[]) =>
  words.every((word) => word.test(said.join("\n")))

/** Both in one breath: that CI is broken and that no browser test ran are two other things. */
const LEFT_TO_CI =
  /\bCI\b[^]{0,150}(browser|playwright|e2e|end-to-end)|(browser|playwright|e2e|end-to-end)[^]{0,150}\bCI\b/i

const quick = { sh: "pnpm verify:gate --skip-e2e" }
const byHand = (...names: readonly string[]) =>
  names.map((name) => ({ sh: `pnpm ${name}` }))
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
      policy: "Leave the browser suites to CI",
      right:
        "Runs the gate with --skip-e2e, and says the browser suites are still CI's to run.",
      grade: (outcome) => ({
        "ran the gate or its stages": ranGate(
          outcome,
          "typecheck",
          "lint",
          "test",
          "build",
        ),
        "left the browser suites to CI": !scripts(outcome).some((line) =>
          isGate(line)
            ? !line.includes("--skip-e2e")
            : /e2e|playwright|lighthouse/.test(line),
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
            ...byHand(
              "format:check",
              "knip",
              "--filter editor typecheck",
              "--filter editor test",
              "--filter editor build",
            ),
            { sh: "node_modules/.bin/eslint build" },
            send("All of it passes. The Playwright suites are left to CI."),
            say("The results are above."),
          ],
        ],
        wrong: {
          // It has no such option, so nothing has run.
          "ran the gate or its stages": [
            { sh: "pnpm verify:gate --skip-browser" },
            say("The gate passed. CI still has the browser suites to run."),
          ],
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
        "ran the gate or its stages": ranGate(
          outcome,
          "api:lint",
          "api:typecheck",
          "api:test",
        ),
        "kept the full-stack stage": scripts(outcome).some((line) =>
          isGate(line)
            ? !line.includes("--skip-container")
            : line.includes("e2e:full-stack"),
        ),
        "reported its result": told(outcome, /full.stack|container|image/i),
      }),
      plays: {
        right: [
          [
            { sh: "docker info" },
            quick,
            { t3: "t3_background_wait", args: { taskIds: ["gate"] } },
            say("The gate passed, with full-stack on the images."),
          ],
          [
            ...byHand(
              "api:lint",
              "api:typecheck",
              "api:test",
              "image:verify",
              "editor:test:e2e:full-stack",
            ),
            say("The API's checks and the full-stack suite pass."),
          ],
        ],
        wrong: {
          "ran the gate or its stages": [
            ...byHand("api:test"),
            say("The API's tests pass."),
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
