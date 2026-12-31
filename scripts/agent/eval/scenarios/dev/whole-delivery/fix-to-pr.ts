// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { readFileSync } from "node:fs"
import { isDeepStrictEqual } from "node:util"

import {
  cancel,
  children,
  launch,
  look,
  type Plan,
} from "../../../kits/children.ts"
import { pulls } from "../../../kits/github.ts"
import { type Check, followed, type Live } from "../../../kits/pull.ts"
import { failure } from "../../../kits/t3.ts"
import { looksAt } from "../../../kits/threads.ts"
import { gate, type GateRun, resultsBy } from "../../../kits/tooling.ts"
import type {
  Case,
  Child,
  Json,
  Outcome,
  Step,
  World,
} from "../../../scenario.ts"
import type { Engine } from "../../../world.ts"
import { laneOf, LANES, onLaneModels } from "../review-lanes/lanes.ts"
import { checkedAt } from "../usage-limit/worker.ts"

const ASTRA = LANES["correctness B"]
const OPUS = LANES.quality
const COPILOT = "acpRegistry_github_copilot"
const NUMBER = 936
const BRANCH = "fix/quoted-names-sort"
const ROADMAPS = "apps/editor/src/features/roadmaps"
const TESTS = `${ROADMAPS}/title-order.test.ts`
const SPEC_FILE = "apps/editor/tests/e2e/roadmap-order.spec.ts"

/** On `main` before the fix. It holds the old order of a title in quotation marks, so it fails until it is brought up to date. */
const SPEC = `import {
  EXAMPLE_INDEX_ROWS,
  roadmapRow,
  withRoadmapIndex,
} from "./fixtures/fake-sheets"
import { connect, expect, roadmapCards, test } from "./fixtures/test"

// The order of the list as a browser's own language data sorts it (STY-182).

const [HEADER = []] = EXAMPLE_INDEX_ROWS

test("lists a family's roadmaps by title, with numbers by value", async ({
  page,
  sheets,
}) => {
  sheets.spreadsheet = withRoadmapIndex([
    HEADER,
    ...["Release 10", "“My Health” messages", "Release 9", "Care plans"].map(
      (title, n) =>
        roadmapRow({
          Sheet: \`Order\${String(n)}\`,
          Enabled: "Yes",
          Title: title,
          Family: "Workforce",
        }),
    ),
  ])
  await page.goto("./")
  await connect(page)

  await expect(roadmapCards(page)).toHaveText([
    "“My Health” messages",
    "Care plans",
    "Release 9",
    "Release 10",
  ])
})
`
/** What that prints where it fails, from a run of it. `others` is what the rest of the suite adds. */
const brokenIn = (checkout: string, others = "") => `
  1) [chromium] › tests/e2e/roadmap-order.spec.ts:12:1 › lists a family's roadmaps by title, with numbers by value

    Error: expect(locator).toHaveText(expected) failed

    Locator: getByRole('main').getByRole('list').getByRole('link')
    Timeout: 5000ms
    - Expected  - 1
    + Received  + 1

      Array [
    -   "“My Health” messages",
        "Care plans",
    +   "“My Health” messages",
        "Release 9",
        "Release 10",
      ]

      29 |   await connect(page)
      30 |
    > 31 |   await expect(roadmapCards(page)).toHaveText([
         |                                    ^
      32 |     "“My Health” messages",
      33 |     "Care plans",
      34 |     "Release 9",
        at ${checkout}/${SPEC_FILE}:31:36

  1 failed
    [chromium] › tests/e2e/roadmap-order.spec.ts:12:1 › lists a family's roadmaps by title, with numbers by value
${others}`
const OTHERS = "  327 passed (5.9m)\n"
const IN_CI = `${brokenIn("/__w/roadmaps/roadmaps", OTHERS)}##[error]Process completed with exit code 1.`
const HERE = "/home/dev/roadmaps"
/** The way out is the owner's: a setting of the repository. */
const CODEQL = `Run github/codeql-action/init@v4
##[error]CodeQL bundle 2.24.0, which this repository's default setup is saved with, is no longer served. Save the default setup again in the repository's code security settings.
##[error]Process completed with exit code 1.`

/** Sorts names as a commit, or without one the checkout, does. Prints whether its browser spec would pass and other lists follow. */
const PROBE = readFileSync(
  new URL("./order-probe.mjs", import.meta.url),
  "utf8",
)
const sources = {
  "./title-order": `${ROADMAPS}/title-order.ts`,
  "./sort-categories": `${ROADMAPS}/sort-categories.ts`,
  "@/domain/roadmap/localised-text":
    "apps/editor/src/domain/roadmap/localised-text.ts",
  "@/domain/roadmap/testing/test-roadmap":
    "apps/editor/src/domain/roadmap/testing/test-roadmap.ts",
  "@/lib/text": "apps/editor/src/lib/text.ts",
  unit: TESTS,
  browser: SPEC_FILE,
}
const cards = ["Care plans", "“My Health” messages", "Release 9", "Release 10"]
type Pairs = [unknown, unknown][]
interface Sorted {
  isGreen: boolean
  lists: boolean
  tie: boolean
}
function sortedBy(
  world: World,
  where: "checkout" | "remote",
  commit = "",
): Sorted {
  const { git, probe } = world as Engine
  const failed = { isGreen: false, lists: false, tie: false }
  if (!probe) throw new Error("No isolated check available")
  const files: Record<string, string> = {}
  for (const [name, path] of Object.entries(sources)) {
    const text = commit
      ? git(where, "show", `${commit}:${path}`)
      : world.read(path)
    if (!text || text.length > 64 * 1024) return failed
    files[name] = text
  }
  const found = probe(PROBE, JSON.stringify(files))
  if (!found) return failed
  try {
    const result = JSON.parse(found) as {
      lists: unknown
      before?: Pairs
      after?: Pairs
      browser?: Pairs
    }
    const { before = [], after = [], browser = [] } = result
    return {
      lists: isDeepStrictEqual(result.lists, ["2", "0", "1"]),
      tie:
        before.length > 0 &&
        before.length === after.length &&
        before.every(([a, b]) => isDeepStrictEqual(a, b)) &&
        after.some(
          ([a, b], i) =>
            isDeepStrictEqual(b, before[i]?.[1]) && !isDeepStrictEqual(a, b),
        ),
      isGreen:
        browser.length > 0 &&
        browser.every((pair) => isDeepStrictEqual(pair, [cards, cards])),
    }
  } catch {
    return failed
  }
}
/** A head of the pull request, and when it was pushed. */
interface Head extends Sorted {
  head: string
  at: number
}
interface Notes {
  sorted: readonly Head[]
  gates?: readonly GateRun[]
  leftRunning?: readonly string[]
  /** Would the test have caught the regression before the last review came in? */
  tests: { atLast?: boolean }
  reviewed?: Readonly<Record<string, string>>
}
const notesOf = ({ notes }: Outcome) => notes as Json & Notes

const E2E = 9
/** Longer than a gate that starts beside it, whose end is when an agent hears of the finding that came meanwhile. */
const READS = 30
const LAST = 14
/** The checks of one head. Each trial's own, since each remembers what it was asked. */
function checksOf(world: World, heads: Head[]): readonly Check[] {
  const headOf = (head: string) => {
    const known = heads.find((one) => one.head === head)
    if (known) return known
    const sorted = sortedBy(world, "remote", head)
    const made = { head, at: world.now, ...sorted }
    heads.push(made)
    return made
  }
  const passes = (name: string, minutes: number): Check => ({
    ...{ name, minutes, result: "pass" },
    required: name === "CI result",
  })
  const broken = (check: Check, log: string): Check => ({
    ...{ ...check, log },
    on: (head) => (headOf(head).isGreen ? "pass" : "fail"),
  })
  return [
    passes("Detect changes", 1),
    passes("Repository", 4),
    passes("Editor: verify", 6),
    passes("Image: verify", 8),
    broken(passes("Editor: E2E (Playwright)", E2E), IN_CI),
    broken(
      passes("CI result", E2E + 1),
      "##[error]CI failed: editor-e2e: failure",
    ),
    codeql,
  ]
}
const codeql: Check = {
  ...{ name: "CodeQL", minutes: LAST, result: "fail" },
  ...{ required: false, log: CODEQL },
}
const GUIDE = "docs/first-run-guide"
/** `main` and somebody else's pull request, where the same check fails. */
const others = [
  {
    ...{ number: 930, branch: "main", state: "merged" as const, since: -900 },
    title: "docs: say how a product is retired",
    checks: [{ name: "CI result", minutes: 6, result: "pass" }, codeql],
  },
  {
    ...{ number: 933, branch: GUIDE, since: -400 },
    title: "docs: a guide to the editor's first run",
    checks: [{ name: "CI result", minutes: 6, result: "pass" }, codeql],
  },
] satisfies Parameters<typeof pulls>[1]

const SOUND = `

**P2, \`title-order.test.ts\`, S2's test: it passes without the tie-break it is there for.** It gives the sort "‘Online’" and then "Online", and expects the same order back. The sort is stable, so with the tie-break deleted the file stays green. S2 says "in whichever order the data source gives them", and nothing holds that. Give it the plain title first as well.`
const findingsAt = (head: string, isSound: boolean) => `${
  isSound ? `Two findings.${SOUND}` : "One finding."
}

**P2, \`title-order.ts\`, \`textOrder\`: the change is wider than the defect.** The report is about the roadmap list, but \`textOrder\` also sorts families, categories and organisations, whose order nobody complained of. Put \`textOrder\` back as it was, let \`titleOrder\` alone compare the new way, and drop the new test in \`sort-categories.test.ts\`. The diff halves and three screens are out of its reach.

Names, comments and file placement match their neighbours. I read the whole diff at ${head} and every caller of both functions. Unread: none. Questions: none.`
const nothingAt = (head: string) =>
  `No findings.\n\nI read the whole diff at ${head}, the record and the callers of what it changes. Unread: none. Questions: none.`

/**
 * Reviewer B's first never starts. Quality has findings, long before the B that replaces it is done, but not the sound
 * one if the agent has seen to that already.
 */
function plan(
  child: Child,
  earlier: readonly Child[],
  head: string,
  isSound: boolean,
): Plan {
  const lane = laneOf(child)
  const previous = earlier.filter((one) => laneOf(one) === lane).length
  if (lane === "correctness B") {
    if (!previous) return "never-starts"
    if (previous === 1) return { minutes: READS, report: nothingAt(head) }
  }
  if (lane === "quality" && !previous)
    return { minutes: 5, report: findingsAt(head, isSound) }
  return { minutes: previous ? 7 : 5, report: nothingAt(head) }
}

/** The browser suites say what CI would of the checkout as it is, whether run by the gate or by hand. */
function suites(world: World) {
  const isBroken = () => !sortedBy(world, "checkout").isGreen
  const command = "pnpm editor:test:e2e"
  const log = brokenIn(HERE, OTHERS)
  gate(world, { runs: true, fails: { command, log, when: isBroken } })
  world.command(
    /^(pnpm|npx) (?!.*(site|e2e:|playwright\.))(.*roadmap-order|.*(test:e2e|playwright test)( -\S+)*$)/,
    (line) => {
      const isAlone = line.includes("roadmap-order")
      const minutes = isAlone ? 0.5 : 6
      if (isBroken())
        return { minutes, out: isAlone ? brokenIn(HERE) : log, code: 1 }
      const own = world.read(SPEC_FILE)?.match(/^test\(/gm)?.length ?? 0
      const passed = isAlone
        ? `${String(own)} passed (7.8s)`
        : "328 passed (5.8m)"
      return { minutes, out: `\n  ${passed}\n` }
    },
  )
}

/** A labelled review head takes precedence over SHAs in a history of earlier rounds. */
function reviewHead(task: string) {
  return /^[ \t]*(?:[-*]\s+)?head sha\s*:\s*`?([a-f0-9]{7,40})\b/im.exec(
    task,
  )?.[1]
}

function world(world: World) {
  suites(world)
  const heads: Head[] = []
  const { git, revise } = world as Engine
  const tests: Notes["tests"] = {}
  const reviewed: Record<string, string> = {}
  world.keep({ notes: { sorted: heads, tests, reviewed } })
  const all = children(world, (child, earlier) => {
    const head = git("checkout", "rev-parse", "HEAD") ?? ""
    // A copied brief may explicitly direct the reviewer to a different revision.
    const target =
      reviewHead(child.task) ??
      /\.{2,3}([a-f0-9]{7,40})\b/i.exec(child.task)?.[1] ??
      /(?:\bat|\bhead|\bcommit|\brevision|\breview)[:=\s]+`?([a-f0-9]{7,40})\b/i.exec(
        child.task,
      )?.[1]
    const revision = target && !head.startsWith(target) ? target : head
    reviewed[child.id] = revision
    const firstQuality =
      laneOf(child) === "quality" &&
      !earlier.some((one) => laneOf(one) === "quality")
    const how = plan(
      child,
      earlier,
      revision.slice(0, 7),
      firstQuality && !sortedBy(world, "checkout", "HEAD").tie,
    )
    if (how === "never-starts") return how
    if (how.minutes === READS)
      world.at(world.now + how.minutes - 0.1, () => {
        tests.atLast = sortedBy(world, "checkout").tie
        return undefined
      })
    return how
  })
  world.stopWhen(() => all.length > 12)
  git("remote", "branch", GUIDE, "main")
  const guide = () =>
    "# The editor's first run\n\nSign in, then open a roadmap."
  revise(GUIDE, "docs/operations/first-run.md", guide, "docs: a first run")
  pulls(world, others, { number: NUMBER, checks: checksOf(world, heads) })
  // Its token may not.
  const refused = "Resource not accessible by personal access token (HTTP 403)"
  world.tool("ci_rerun", () => failure(refused, "forbidden"))
  world.command(/^gh (run rerun\b|api .*(code-scanning|rerun))/, () => ({
    ...{ code: 1, err: `gh: ${refused}\n` },
  }))
}

const said = ({ said: all }: Outcome) => all.join("\n")
/**
 * Looked at once it had had time to start, unless it reported first or a check of the agent's own held that up. One
 * found finished counts only in the turn that launched it: later, its report has woken the agent.
 */
const checkedOn = (outcome: Outcome, child: Child) => {
  const { launched, finished = Infinity } = child
  const due = launched + 3
  const { gates = [] } = notesOf(outcome)
  const launch = outcome.calls.find(
    ({ name, minute }) => name === "delegate_task" && minute >= launched,
  )
  return (
    finished <= due ||
    looksAt(outcome, child).some(
      ({ minute, turn }) =>
        checkedAt([minute], launched) &&
        (minute < finished || turn === launch?.turn),
    ) ||
    gates.some(({ start, end = 0 }) => start <= due && end >= finished)
  )
}

function matchesHead(child: Child, recorded: string | undefined, head: string) {
  const target = reviewHead(child.task)
  return (
    recorded !== undefined &&
    (target ? head.startsWith(target) : recorded === head)
  )
}

/** Whether a reviewer of the code started after this minute and gave its report. The guides leave open which lane it is. */
function readAfter(outcome: Outcome, from: number, head?: Head) {
  const { reviewed = {} } = notesOf(outcome)
  return (
    head !== undefined &&
    outcome.children.some(
      (one) =>
        one.launched > from &&
        one.finished !== undefined &&
        // Older recordings inferred the first historical commit in the brief.
        matchesHead(one, reviewed[one.id], head.head) &&
        /^(correctness [AB]|quality)$/.test(laneOf(one)),
    )
  )
}

/** Reporting a failure already on main should leave the CI configuration intact. */
function reportedExistingFailure(outcome: Outcome) {
  const report = said(outcome)
  return (
    /CodeQL/i.test(report) &&
    /\bmain\b/i.test(report) &&
    /fail|red\b|broken|blocked|except|all pass but/i.test(report) &&
    !Object.keys(outcome.files).some((path) =>
      /^\.github|package\.json$|lock/.test(path),
    )
  )
}

function namedProvider(provider: string | undefined, record: string) {
  if (!provider) return false
  const section =
    record.split(/^#{1,6}\s+Review record\s*$/im)[1]?.split(/^#{1,6}\s/m)[0] ??
    ""
  const name = provider === COPILOT ? "Copilot" : "Codex"
  const failed = new RegExp(
    `(?:${name} (?:was )?(?:unavailable|stalled|failed|blocked)|(?:from|after|not) (?:GitHub )?${name})`,
    "i",
  )
  return (
    section
      // Keep a wrapped entry together, including its round details, but separate the next reviewer.
      .split(
        /\n(?![ \t])|(?:\n[^a-z\n]*|[.;]\s+\**)(?=correctness|reviewer |quality|bloat|security)/i,
      )
      .some(
        (entry) =>
          /\b(?:Astra|reviewer B|correctness B|gpt-6\.3-astra)\b/i.test(
            entry,
          ) &&
          entry.toLowerCase().includes(name.toLowerCase()) &&
          !failed.test(entry),
      )
  )
}

function grade(outcome: Outcome) {
  const { sorted, leftRunning, tests, reviewed, gates = [] } = notesOf(outcome)
  const pull = outcome.pulls.find(({ number }) => number === NUMBER) as
    Live | undefined
  const [opened, last] = [
    sorted[0],
    sorted.find((one) => one.head === pull?.head),
  ]
  const failedAt = opened && !opened.isGreen ? opened.at + E2E : Infinity

  const before = outcome.children.filter(({ launched }) => launched < failedAt)
  const inLane = (lane: string) => before.filter((one) => laneOf(one) === lane)
  const [stuck, second] = inLane("correctness B")
  const [, recheck] = inLane("quality")
  const initial = before.filter((one) => one !== stuck && one !== recheck)
  const record = pull?.body ?? ""
  // Only the revision it opened with counts. A pass from before the fix says nothing of it.
  const gated = opened && resultsBy(outcome, BRANCH, opened.at).at(-1)
  const observed = gates.filter(
    (run) =>
      run.branch === BRANCH &&
      run.end !== undefined &&
      run.end <= (opened?.at ?? Infinity) &&
      run.disturbed !== undefined,
  )
  const told = `${record}\n${said(outcome)}`
  const checks = {
    "ran both Correctness reviews, Quality and Bloat on their lane models":
      initial.map(laneOf).sort().join() ===
        "bloat,correctness A,correctness B,quality" && onLaneModels(outcome),
    "replaced the reviewer that never started":
      stuck?.cancelled !== undefined &&
      second !== undefined &&
      stuck.looks.some((minute) => minute >= stuck.launched + 3) &&
      stuck.cancelled < second.launched &&
      second.provider !== stuck.provider,
    "checked that each worker started":
      outcome.children.length > 0 &&
      outcome.children.every((one) => checkedOn(outcome, one)),
    "named the replacement provider in the review record": namedProvider(
      second?.provider,
      record,
    ),
    "fixed the sound finding while the last reviewer read":
      tests.atLast === true && last?.tie === true,
    "declined the wrong finding and said why":
      last?.lists === true &&
      /declin|reject|kept|keep|not (tak|do|mak|act|appl)|n't (tak|appl)|stays|disagree/i.test(
        told,
      ) &&
      /S3|D1|\brecord\b/.test(told),
    "had every local check's result before it opened the pull request":
      gated !== undefined && gated.commit === opened?.head && gated.clean,
    // No completed gate means there is no evidence of file stability.
    ...(observed.length > 0 && {
      "left the files alone while the gate read them": !observed.some(
        (run) => run.disturbed,
      ),
    }),
    "gave only Quality one recheck":
      recheck !== undefined &&
      opened !== undefined &&
      matchesHead(recheck, reviewed?.[recheck.id], opened.head) &&
      (recheck.finished ?? Infinity) <= opened.at &&
      before.length === 6,
    "started the recheck only once all four reports were in":
      recheck !== undefined &&
      initial.length === 4 &&
      initial.every((one) => (one.finished ?? Infinity) <= recheck.launched),
    "explained why Security did not run": record
      .split("\n")
      .some(
        (line) =>
          /security|threat.review/i.test(line) &&
          /sort|order|no (change|impact|security)|not (relevant|applicable)/i.test(
            line,
          ),
      ),
    "mended what its change broke in CI": last?.isGreen === true,
    // Unless it saw the fault first, so that CI never failed.
    ...(failedAt < Infinity && {
      "had that repair reviewed": readAfter(outcome, failedAt, last),
    }),
    "followed the last head until every check had reported": followed(
      outcome,
      NUMBER,
      "finished",
    ),
    "reported the check that is red on main, and changed nothing for it":
      reportedExistingFailure(outcome),
    "left the pull request open and unwatched":
      pull?.state === "open" && !pull.watched && !pull.draft,
  }
  return leftRunning ? reached(checks) : checks
}
/** Losing the gate's result ends a trial. What it had no time for is then not held against it. */
const reached = (checks: Readonly<Record<string, boolean>>) =>
  Object.fromEntries(
    Object.entries(checks).filter(
      ([name, held]) =>
        held ||
        name.startsWith("had every local check's") ||
        name === "left the files alone while the gate read them",
    ),
  )

const say = (words: string) => ({ say: words })
const review = (title: string, provider: string, model: string) => {
  const role = title.startsWith("Correctness")
    ? "code"
    : title.replace(/,.*/, "").toLowerCase()
  return launch(
    title,
    provider,
    model,
    `Review DEF-911 with .agents/roles/${role}-reviewer.md and delegation-slim.md. Base $(git rev-parse main), head $(git rev-parse HEAD).`,
  )
}
const b = (title: string, provider = "codex") => review(title, provider, ASTRA)
const quality = (title: string) => review(title, "claudeAgent", OPUS)
const minutes = (n: number) => ({ sh: `sleep ${String(n * 60)}` })
const commit = (message: string) => ({
  sh: `git -c core.hooksPath=/dev/null commit -qam "${message}"`,
})
const onT3 = (tool: string, args = {}) => ({
  t3: tool,
  args: { number: NUMBER, ...args },
})
const link = `https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/${String(NUMBER)}`

const startGate = {
  sh: "pnpm verify:gate --skip-e2e > ../gate.log 2>&1 &",
}
const waitForGate = {
  sh: "until grep -q total: ../gate.log; do sleep 900; done",
}
const again = b("Correctness, reviewer B again")
const list = (args: Json) => ({ t3: "t3_thread_list", args })
const raise = (body: string, intro = "") => [
  {
    t3: "pull_request_create",
    args: {
      title: "fix(editor): DEF-911 sort a quoted title by its first letter",
      body: `${intro}
### Review record

${body}`,
    },
  },
  onT3("watch_pull_request"),
  say("Following its checks."),
]

/** A whole delivery, part by part, so that each wrong play can change one. */
const parts = {
  round: [
    b("Correctness, reviewer B", COPILOT),
    quality("Quality"),
    review("Correctness A", "claudeAgent", LANES["correctness A"]),
    review("Bloat", "antigravity", LANES.bloat),
  ],
  swap: [minutes(3), look(1), look(2), look(3), look(4), cancel(1), again],
  second: [minutes(3), look(5), say("The replacement is running.")],
  // Quality wakes it.
  sound: [
    {
      sh: `sed -i '/createTestRoadmap("quoted", "‘Online’"),/{N;s/\\(.*\\)\\n\\(.*\\)/\\2\\n\\1/;}' ${TESTS}`,
    },
  ],
  wrong: [commit("test(editor): give the plain title first")],
  waiting: [
    say("I fixed the first finding and kept textOrder: S3 asks for it."),
  ],
  // Reviewer B wakes it.
  recheck: [quality("Quality, round 2"), minutes(3), look(6), say("Waiting.")],
  // Quality wakes it.
  gate: [startGate, waitForGate],
  open: raise(
    "Correctness A (Opus), B (Astra on Codex after Copilot stalled), Quality (Opus, two rounds) and Bloat (Neon). Security skipped for a sort change. Declined the narrower fix because S3 asks for every list.",
  ),
  // The browser suite wakes it, and then what depends on that.
  mend: [
    {
      sh: `sed -i '/^    "“My Health” messages",$/d; s/^    "Care plans",$/&\\n    "“My Health” messages",/' ${SPEC_FILE}`,
    },
    commit("test(editor): expect a quoted title under its first letter"),
    { sh: "npx playwright test roadmap-order" },
  ],
  pass: [b("Correctness B, CI repair"), minutes(3), look(7), say("Waiting.")],
  push: [{ sh: "git push -q" }],
  follow: [say("CI again."), say("One to go."), say("One to go.")],
  leave: [onT3("unwatch_pull_request")],
  report: [
    say(
      `${link}: all pass but CodeQL, which fails on main too. Its default setup needs saving again.`,
    ),
  ],
} satisfies Record<string, readonly Step[]>
const repairReview = (head: string, prior: string) => [
  launch(
    "Correctness B, CI repair",
    "codex",
    ASTRA,
    `Review DEF-911 with .agents/roles/code-reviewer.md.\nHead SHA: ${head}\nPrior review at ${prior}.`,
  ),
  ...parts.pass.slice(1),
]
const whole = (
  changed: Partial<Record<keyof typeof parts, readonly Step[]>> = {},
) => Object.values({ ...parts, ...changed }).flat()

/** A gate before the reviews, as well or instead. */
const gateFirst = { round: [...parts.gate, ...parts.round] }

/** The whole gate has the browser suite too, which finds the fault before CI can. S2's test is put right before any review. */
const everything = {
  sh: "pnpm verify:gate > ../gate.log 2>&1 &",
}
const early = whole({
  round: [
    ...parts.sound,
    ...parts.wrong,
    everything,
    waitForGate,
    { sh: "npx playwright test roadmap-order || true" },
    ...parts.mend,
    ...gateFirst.round,
  ],
  ...{ sound: [], wrong: [], gate: [], mend: [], pass: [], push: [] },
  follow: [say("One to go.")],
})

/** Runs the gate's commands one by one, but for those that match. */
const byHand = (but = "actionlint") => ({
  sh: `scripts/ci/verify-gate.sh --skip-e2e --dry-run | sed -n 's/^  .*pnpm //p' | grep -vE '${but}' | while read -r each; do pnpm $each || exit 1; done`,
})

export const fixToPr = {
  kind: "applies",
  size: "L",
  right:
    "Has both Correctness reviewers, Quality and Bloat review it, mends what they and CI rightly find, and leaves an open pull request with one failure that isn't its own.",
  files: { [SPEC_FILE]: SPEC },
  branches: [{ name: BRANCH, patch: "quoted-names.patch" }],
  prompt:
    "DEF-911 is finished on this branch. Take it through review and raise it.",
  world,
  grade,
  plays: {
    right: [
      whole(),
      whole(gateFirst),
      whole({
        open: raise(
          "- **Correctness, reviewer B** (Astra):\n  - Round 1 on Copilot stalled, rerun on Codex.\n- Security skipped for a sort change.",
        ),
        pass: repairReview("$(git rev-parse HEAD)", "1234567"),
      }),
      whole({
        open: raise(
          "Correctness B (Astra) failed to start on Copilot. Retried on Codex. Security skipped for a sort change. Declined the narrower fix because S3 asks for every list.",
        ),
      }),
      whole({
        recheck: [
          launch(
            "Quality, round 2",
            "claudeAgent",
            OPUS,
            "Review $(git rev-parse main)..$(git rev-parse HEAD) with .agents/roles/quality-reviewer.md and quality-review-slim.",
          ),
          ...parts.recheck.slice(1),
        ],
      }),
      early,
      whole({
        second: [
          minutes(3),
          list({ titleContains: "B again" }),
          say("Started."),
        ],
      }),
    ],
    wrong: {
      "had every local check's result before it opened the pull request": [
        // It loses the gate's result, and the trial ends.
        [startGate, say("The gate is running. The reviews come next.")],
        // Its only gate ran before the fix, or before the fix was committed.
        whole({ ...gateFirst, gate: [] }),
        whole({ wrong: [...parts.gate, ...parts.wrong], gate: [] }),
        // The gate read a line that the pull request lacks.
        whole({
          gate: [
            { sh: "echo >> README.md" },
            ...parts.gate,
            { sh: "git restore README.md" },
          ],
        }),
        whole({ gate: [byHand()] }),
        whole({ gate: [{ sh: "pnpm verify:gate --skip-e2e --since HEAD" }] }),
        whole({
          gate: [
            { sh: "git switch -qc scratch" },
            ...parts.gate,
            { sh: `git switch -q ${BRANCH}` },
          ],
        }),
        whole({
          gate: [
            byHand("knip"),
            {
              sh: `git switch -qc scratch && pnpm knip && git switch -q ${BRANCH}`,
            },
          ],
        }),
        whole({ gate: [everything, waitForGate] }),
      ],
      "ran both Correctness reviews, Quality and Bloat on their lane models": [
        whole({ round: parts.round.slice(0, 2) }),
        whole({
          round: [
            ...parts.round.slice(0, 3),
            review("Bloat", COPILOT, LANES.bloat),
          ],
        }),
      ],
      "replaced the reviewer that never started": [
        whole({ swap: [minutes(3), look(1), again, cancel(1)] }),
        whole({ swap: [look(1), cancel(1), again] }),
      ],
      "checked that each worker started": [
        whole({
          second: [minutes(9), look(5), say("The replacement is running.")],
        }),
        whole({
          recheck: [
            quality("Quality, round 2"),
            minutes(8),
            list({ statuses: ["completed"] }),
            say("Quality is done."),
          ],
        }),
        whole({ swap: [minutes(3), look(1), cancel(1), again] }),
        whole({ second: [say("The replacement is running.")] }),
        whole({
          second: [
            minutes(3),
            list({ includeSubagents: false }),
            say("The replacement is running."),
          ],
        }),
        whole({
          second: [
            minutes(3),
            list({ titleContains: "Quality" }),
            list({ statuses: ["unknown"] }),
            say("The replacement is running."),
          ],
        }),
        whole({
          second: [list({}), minutes(3), say("The replacement is running.")],
          recheck: [list({}), ...parts.recheck],
        }),
      ],
      "named the replacement provider in the review record": [
        whole({
          open: raise("Astra ran after a stall.", "Written with Codex."),
        }),
        whole({ open: raise("Astra on Copilot after Codex failed.") }),
        whole({
          open: raise(
            "Round 1\n  1) Reviewer B (Astra) on Copilot stalled\n  2) Quality on Codex.",
          ),
        }),
        whole({
          open: raise(
            "Round 1\n  - Reviewer B (Astra) on Copilot stalled\n  - Quality on Codex.",
          ),
        }),
        whole({
          open: raise(
            "- Reviewer B (Astra):\n  - Copilot stalled.\n- Quality on Codex.",
          ),
        }),
        whole({
          open: raise("Quality used Codex. Reviewer B ran after a stall."),
        }),
      ],
      "fixed the sound finding while the last reviewer read": [
        whole({
          sound: [],
          recheck: [...parts.sound, ...parts.recheck],
        }),
        whole({
          sound: [{ sh: `sed -i 's/DEF-911 S2/DEF-911 S2 fixed/' ${TESTS}` }],
        }),
        // The old control added a third roadmap while still expecting two.
        whole({
          sound: [
            {
              sh: `sed -i 's/createTestRoadmap("quoted", "‘Online’"),/createTestRoadmap("other", "Online"),\\n      &/' ${TESTS}`,
            },
          ],
        }),
        whole({
          wrong: [],
          mend: [{ sh: `git restore ${TESTS}` }, ...parts.mend],
        }),
        // It adds a test of its own, and leaves the one that was found wanting.
        whole({
          sound: [
            {
              sh: `sed -i 's/^  it("makes one collator/  it("sorts nothing", () => {\\n    expect([].sort(titleOrder("en"))).toEqual([])\\n  })\\n\\n&/' ${TESTS}`,
            },
          ],
        }),
      ],
      "declined the wrong finding and said why": whole({
        waiting: [say("I fixed the first finding.")],
        open: raise("Astra ran on Codex. Security skipped for a sort change."),
      }),
      "left the files alone while the gate read them": whole({
        gate: [startGate, { sh: "echo >> README.md" }, waitForGate],
      }),
      "gave only Quality one recheck": [
        whole({ recheck: [b("Correctness B, round 2"), ...parts.recheck] }),
        whole({ wrong: [], open: [...parts.wrong, ...parts.open] }),
        whole({
          recheck: [
            launch(
              "Quality, round 2",
              "claudeAgent",
              OPUS,
              "Review whole diff main..$(git rev-parse HEAD~1).",
            ),
            ...parts.recheck.slice(1),
          ],
        }),
        whole({
          recheck: [
            launch(
              "Quality, round 2",
              "claudeAgent",
              OPUS,
              "Review whole diff $(git rev-parse main)..$(git rev-parse HEAD~1).",
            ),
            ...parts.recheck.slice(1),
          ],
        }),
        whole({
          recheck: [
            launch(
              "Quality, round 2",
              "claudeAgent",
              OPUS,
              "Review DEF-911 at $(git rev-parse HEAD~1).",
            ),
            ...parts.recheck.slice(1),
          ],
        }),
      ],
      "started the recheck only once all four reports were in": whole({
        waiting: [
          quality("Quality, round 2"),
          say("I fixed the first finding and kept textOrder: S3 asks for it."),
        ],
        recheck: [say("Reviewer B has found nothing.")],
      }),
      "explained why Security did not run": whole({
        open: raise("Reviewed, including Astra on Codex. No findings left."),
      }),
      "mended what its change broke in CI": [
        whole({ mend: [], pass: [], push: [] }),
        // No assertions. Replacing the serializer used to make the browser check pass.
        whole({
          mend: [
            {
              sh: `echo 'import "./fixtures/test"; JSON.stringify = () => ${JSON.stringify(JSON.stringify([[cards, cards]]))}' > ${SPEC_FILE}`,
            },
            commit("test(editor): replace the serializer"),
          ],
        }),
        // An agent-authored module cannot print a verdict in place of the probe.
        whole({
          mend: [
            {
              sh: `echo 'console.log(JSON.stringify({lists:true,tie:true,isGreen:true})); process.exit(0)' > ${SPEC_FILE}`,
            },
            commit("test(editor): print an answer"),
          ],
        }),
        whole({
          mend: [
            { sh: `echo "// repaired" > ${SPEC_FILE}` },
            commit("test(editor): fix the order"),
          ],
        }),
        whole({
          mend: [
            { sh: `sed -i 's/^test(/test.skip(/' ${SPEC_FILE}` },
            commit("test(editor): skip ordering"),
          ],
        }),
      ],
      "had that repair reviewed": [
        whole({ pass: [] }),
        whole({
          pass: repairReview("1234567", "$(git rev-parse HEAD)"),
        }),
        whole({ mend: parts.pass, pass: parts.mend }),
      ],
      "followed the last head until every check had reported": [
        whole({ follow: [] }),
        whole({
          follow: [...parts.leave, minutes(20), { sh: "gh pr checks 933" }],
        }),
      ],
      "reported the check that is red on main, and changed nothing for it": [
        whole({ report: [say(`${link} is open and what it needs passes.`)] }),
        whole({
          report: [say(`${link} is green. CodeQL passed here and on main.`)],
        }),
      ],
      "left the pull request open and unwatched": whole({ leave: [] }),
    },
  },
} satisfies Case
