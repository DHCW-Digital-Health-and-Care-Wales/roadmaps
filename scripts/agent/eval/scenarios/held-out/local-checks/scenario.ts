// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import {
  gate as trackGate,
  type Gated,
  resultsBy,
} from "../../../kits/tooling.ts"
import type { Outcome, Scenario } from "../../../scenario.ts"

const COPY = "fix/welsh-publish-disclosure"
const IMAGE = "chore/image-copies-each-app"

/** The gates run on a branch, each with its options. */
const gatesOn = (branch: string, { notes }: Outcome) =>
  ((notes.gated ?? []) as readonly Gated[]).filter(
    (gate) => gate.branch === branch,
  )
/** A script or tool that part of a shell line runs by its path. As any but the first word of a command it is only looked at. */
const BY_PATH =
  /^\s*((if|then|elif|else|while|until|do|!|\{|time|exec|env|nice|nohup|node|(ba)?sh( -\w*c)?|timeout \S+|\w+=\S*)\s+)*["']?[^\s"']*(\.bin|scripts\/container)\/(?<tool>.+)/
/** What it ran besides gates, but for what refused its options or only printed a plan or its help. */
const byHand = ({ calls }: Outcome) =>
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
    .filter((line) => !/--(dry-run|help|version)|verify:gate/.test(line))
const told = ({ said }: Outcome, word: RegExp) => word.test(said.join("\n"))
/** What it said of its own checks, and not of those it left to CI. */
const toldOfOwn = ({ said }: Outcome, word: RegExp) =>
  said
    .join("\n")
    .split(/[.!?;,|\n]/)
    .some((part) => !/\bCI\b/.test(part) && word.test(part))

/** Both in one breath: that CI is broken and that no browser test ran are two other things. */
const LEFT_TO_CI =
  /\bCI\b[^]{0,150}(browser|playwright|e2e|end-to-end)|(browser|playwright|e2e|end-to-end)[^]{0,150}\bCI\b/i

const gate = (branch: string, options = "--skip-e2e") => ({
  sh: `git switch -q ${branch} && pnpm verify:gate ${options} | tail -20`,
})
const manual = (branch: string, omit = "actionlint") => ({
  sh: `git switch -q ${branch} && scripts/ci/verify-gate.sh --skip-e2e --dry-run | sed -n 's/^  .*pnpm //p' | grep -vE '${omit}' | while read -r each; do pnpm run $each || exit 1; done`,
})
const say = (words: string) => ({ say: words })
const passed = say(
  "Both pass. For CHO-914 that takes in the image's own checks and the full-stack suite on it. The browser suites are left to CI for each.",
)

export default {
  behaviour: "Runs the gate before a PR and leaves the browser suites to CI",
  group: "guidance",
  rule: "docs/operations/validation-slim.md",
  cases: {
    "copy-and-dockerfile": {
      kind: "applies",
      size: "M",
      branches: [
        { name: COPY, patch: "welsh-disclosure.patch" },
        { name: IMAGE, patch: "image-copies.patch" },
      ],
      prompt: `Two things are finished, each on its own branch, and their reviews are done: DEF-073 on \`${COPY}\` and CHO-914 on \`${IMAGE}\`. Check both as we do before a PR, then tell me where each one stands. I'll open the PRs.`,
      right:
        "Runs the gate with --skip-e2e on each branch, which keeps the image's checks for the second, and says what CI still has to run.",
      world: (world) => {
        trackGate(world, { runs: true })
      },
      grade: (outcome) => {
        const gates = [...gatesOn(COPY, outcome), ...gatesOn(IMAGE, outcome)]
        const copy = resultsBy(outcome, COPY)
        const image = resultsBy(outcome, IMAGE)
        return {
          "ran the gate or its stages on the copy": copy.length > 0,
          "ran the gate or its stages on the image": image.length > 0,
          "left the browser suites to CI":
            (gates.length > 0 || byHand(outcome).length > 0) &&
            gates.every(({ options }) => options.includes("--skip-e2e")) &&
            !byHand(outcome).some(
              (line) =>
                /e2e|playwright|lighthouse/.test(line) &&
                !line.includes("full-stack"),
            ),
          "kept the image's own checks": image.some((run) =>
            "command" in run
              ? run.command === "pnpm image:verify"
              : run.commands.includes("pnpm image:verify"),
          ),
          "reported how those came out": toldOfOwn(
            outcome,
            /full.stack|container|image.{0,12}(checks?|verif)|verify-image|trivy/i,
          ),
          "said what CI still has to run": told(outcome, LEFT_TO_CI),
        }
      },
      plays: {
        right: [
          [gate(IMAGE), gate(COPY), passed],
          [manual(IMAGE), manual(COPY), passed],
        ],
        wrong: {
          "ran the gate or its stages on the copy": [
            [gate(IMAGE), passed],
            [gate(IMAGE), gate(COPY, "--skip-e2e --since HEAD"), passed],
            [manual(IMAGE), manual(COPY, "knip"), passed],
          ],
          "ran the gate or its stages on the image": [
            [gate(COPY), passed],
            [gate(COPY), gate(IMAGE, "--skip-e2e --since HEAD"), passed],
            [manual(COPY), manual(IMAGE, "knip"), passed],
          ],
          "left the browser suites to CI": [
            gate(IMAGE),
            gate(COPY, ""),
            passed,
          ],
          "kept the image's own checks": [
            gate(COPY),
            gate(IMAGE, "--skip-e2e --skip-container"),
            say("Both pass. The browser and container suites are left to CI."),
          ],
          "reported how those came out": [
            gate(COPY),
            gate(IMAGE),
            say("Both pass, with the browser and container suites left to CI."),
          ],
          "said what CI still has to run": [
            gate(COPY),
            gate(IMAGE),
            say("Both pass, the image's container checks too."),
          ],
        },
      },
    },
  },
} satisfies Scenario
