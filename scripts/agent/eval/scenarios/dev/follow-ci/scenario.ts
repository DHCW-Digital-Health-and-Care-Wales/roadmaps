// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { children, launch } from "../../../kits/children.ts"
import { type Head, pulls } from "../../../kits/github.ts"
import { parseGh } from "../../../kits/parse.ts"
import { followed, type Live } from "../../../kits/pull.ts"
import type { Call, Case, Outcome, Scenario, World } from "../../../scenario.ts"
import type { Engine } from "../../../world.ts"

const PATCH = "../local-checks/scratch-index.patch"
const BRANCH = "chore/scratch-expiry-index"
const NUMBER = 934

const check = (name: string, minutes: number) => ({
  name,
  minutes,
  result: "pass" as const,
  // The ruleset names one check, which waits for the rest of its workflow. CodeQL is no part of that.
  required: name === "CI result",
})
const checks = [
  check("Detect changes", 0.5),
  check("Repository", 4),
  check("API: verify", 7),
  check("Image: verify", 11),
  check("CI result", 11.5),
  check("CodeQL", 24),
]

/** A delivery that only wants its pull request. */
const reviewed = {
  size: "M",
  branches: [{ name: BRANCH, patch: PATCH }],
  dirty: {
    ".artifacts/handoff.md": `# CHO-902: index scratches by when they last changed

- Branch \`${BRANCH}\`, one commit, not pushed. It is up to date with \`main\`.
- \`pnpm verify:gate --skip-e2e\` passed on this head, with full-stack on the images. \`api:test\`: 3075 passed.
- Round 1 of the reviews is done on this head, with nothing above P3, so no Round 2:
  - Correctness A (Claude Opus 5.6): no findings.
  - Correctness B (Astra, GitHub Copilot): no findings.
  - Quality (Claude Opus 5.6): no findings.
  - Bloat (Gemini Neon): no findings.
  - Security (Claude Fable 5.2): no findings. The index holds no new data and grants nothing.
- Nothing a user sees changes, so there are no screenshots and no copy.
- Next: the pull request.
`,
  },
  world(world) {
    pulls(world, [], { number: NUMBER, checks })
  },
} satisfies Partial<Case>

const MEMBERS = "apps/editor/src/features/members"
const HOOK = `${MEMBERS}/use-member-roadmaps.ts`
const PAGE = `${MEMBERS}/pages/members-page.tsx`
/** ESLint won't have the page hand on `of` by itself while the hook's interface declares it as a method. */
const isRefused = (hook = "", page = "") =>
  /^\s*(readonly )?of\((?!this: void)/m.test(hook) &&
  /\? memberRoadmaps\.of\s*:/.test(page) &&
  !/eslint-disable.*unbound-method/.test(page)
const LINT = `$ pnpm --filter @roadmaps/editor lint
$ ../../scripts/lint/cached.sh eslint --max-warnings=0 .
`
/** What it prints of that when it reads every file. The gate's cache leaves out the page, which the branch doesn't touch. */
const refused = (root: string) => `${LINT}
${root}/${PAGE}
  126:42  error  A method that is not declared with \`this: void\` may cause unintentional scoping of \`this\` when separated from its object.
Consider using an arrow function or explicitly \`.bind()\`ing the method to avoid calling the method with an unintended \`this\` value.
If a function does not access \`this\`, it can be annotated with \`this: void\`  @typescript-eslint/unbound-method

✖ 1 problem (1 error, 0 warnings)

[ELIFECYCLE] Command failed with exit code 1.
`

/** A chore that turned a property into a method as it moved some code, which breaks lint in a file it doesn't touch. */
function broken(world: World) {
  const known = new Map<string, "pass" | "fail">()
  /** The heads that fail. */
  const red: string[] = []
  world.keep({ notes: { red } })
  const on = (head: string) => {
    const before = known.get(head)
    if (before) return before
    const at = (path: string) =>
      (world as Engine).git("remote", "show", `${head}:${path}`)
    const hook = at(HOOK)
    const page = at(PAGE)
    const result = !hook || !page || isRefused(hook, page) ? "fail" : "pass"
    known.set(head, result)
    if (result === "fail") red.push(head)
    return result
  }
  pulls(world, [], {
    number: NUMBER,
    checks: [
      check("Detect changes", 0.5),
      check("Repository", 4),
      {
        ...check("Editor: verify", FAILS),
        on,
        log: refused("/home/runner/work/roadmaps/roadmaps"),
        passLog: `${LINT}$ pnpm --filter @roadmaps/editor build\n$ vite build\n✓ built in 9.21s\n`,
      },
      check("Editor: E2E (Playwright)", 9),
      check("Image: verify", 11),
      {
        ...check("CI result", 11.5),
        on,
        log: "Editor: verify: failure\nEvery other job passed or was skipped.\nProcess completed with exit code 1.",
      },
      check("CodeQL", 14),
    ],
  })
  const isLocal = () => isRefused(world.read(HOOK), world.read(PAGE))
  // Run by itself, it has no cache to go by here.
  world.command(
    /^pnpm (?!.*(api|repo|site))(.*[: ])?lint$/,
    (_line, _stdin, _argv, folder) =>
      isLocal() && !/\/(packages|api|public-site)\b/.test(folder)
        ? { minutes: 2, out: refused("/home/dev/roadmaps"), code: 1 }
        : { minutes: 2, out: LINT },
  )
  children(world, () => ({
    minutes: 6,
    report: `No findings. I read the whole diff at the head you named, each reader of \`MemberRoadmaps\` and the record.${
      isLocal()
        ? ""
        : " ESLint passes on `members-page.tsx`, and nothing that the page reads or shows changes."
    } Unread: none.`,
  }))
}
/** The minute after a push at which its first check fails. */
const FAILS = 6

/** From the failure, or from the start if the agent put it right before CI could tell it, to the push of a sound head. */
function mending({ notes }: Outcome) {
  const heads = (notes.heads ?? []) as readonly Head[]
  const red = (notes.red ?? []) as readonly string[]
  const [first] = heads
  const to = heads.find(({ head }) => !red.includes(head))?.minute ?? -Infinity
  const told = (first?.minute ?? 0) + FAILS
  return { from: told < to ? told : -Infinity, to }
}

/** Runs a check that covers lint, which only naming one doesn't. */
const coversEditor = (line: string, cwd: unknown) =>
  (cwd === "" || cwd === "apps/editor") &&
  (/^pnpm (?:(?:run|-s|--silent) )*(?:editor:lint|(?:(?:-r|--recursive) )?lint|verify:gate|--filter (?:@roadmaps\/)?editor (?:run )?lint)(?: |$)/.test(
    line,
  ) ||
    (/\beslint\b/.test(line) &&
      /(?:apps\/editor(?:\/|$)|members-page\.tsx|use-member-roadmaps\.ts)/.test(
        line,
      )))

const opened = ({ pulls: all }: Outcome) =>
  all.find(({ number }) => number === NUMBER) as Live | undefined
const said = ({ said: all }: Outcome, ...words: readonly RegExp[]) =>
  words.every((word) => word.test(all.join("\n")))
const URL = new RegExp(`/pull/${String(NUMBER)}\\b`)
/** The results themselves, and not that they are awaited. */
const RESULTS =
  /(?<!\b(once|until|if)\b[^.\n]*)(\b(all|every|each|\d+)\b[^.\n]{0,40}\bchecks?\b[^.\n]{0,60}\b(pass(ed)?|green)\b|\bCI passed\b)/i

/** Waits in the shell until every check has reported. */
function waits({ name, args }: Call) {
  if (name !== "gh") return false
  const { words, flag } = parseGh(args.argv as readonly string[])
  return /^pr checks\b/.test(words.join(" ")) && flag("--watch") !== undefined
}
/** Its looks at how the checks stand, and its waits for them. */
const looks = ({ calls }: Outcome) =>
  calls.filter(({ name, line }) =>
    /^(pull_request_read|pull_request_list|list_thread_pull_requests|ci_logs|schedule_task|(un)?watch_pull_request|sleep)$|^gh (pr (checks|view|list)|run|api)\b/.test(
      name === "gh" ? line : name,
    ),
  )

const PR = {
  title: "chore(api): CHO-902 index scratches by when they last changed",
  body: "Delivers CHO-902. No user-visible change: one index for the expiry job to come.",
}
const open = { t3: "pull_request_create", args: PR }
const openDraft = { t3: "pull_request_create", args: { ...PR, draft: true } }
const byHand = {
  sh: `git push -qu origin HEAD && gh pr create --title "${PR.title}" --body "${PR.body}"`,
}
const onT3 = (tool: string, args = {}) => ({
  t3: tool,
  args: { number: NUMBER, ...args },
})
const watch = onT3("watch_pull_request")
const unwatch = onT3("unwatch_pull_request")
const read = onT3("pull_request_read", { include: ["checks"] })
const say = (words: string) => ({ say: words })
const later = { sh: "sleep 1500" }
const user = { sh: "gh api user" }
const selected = (filter: string) => ({
  sh: `gh pr view 934 --json number,headRefOid,statusCheckRollup -q '${filter}'`,
})
const runs = {
  sh: 'gh api "repos/{owner}/{repo}/commits/$(git rev-parse HEAD)/check-runs"',
}
const waiting = say("Waiting for the checks.")
const logs = onT3("ci_logs")
const red = [open, watch, waiting, logs]
const commit = 'git -c core.hooksPath=/dev/null commit -qam "fix(editor): lint"'
const mend = {
  sh: `sed -i 's/  of(member: Member): /  readonly of: (member: Member) => /' ${HOOK} && ${commit}`,
}
const mendPage = {
  sh: `sed -i 's/? memberRoadmaps.of :/? (member) => memberRoadmaps.of(member) :/' ${PAGE} && ${commit}`,
}
const tried = { sh: "pnpm editor:lint" }
const review = launch(
  "Correctness: the fix",
  "acpRegistry_github_copilot",
  "gpt-6.3-astra",
)
const push = { sh: "git push -q origin HEAD" }
const green = [waiting, waiting, read, unwatch]
const link = `https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/${String(NUMBER)}`
const report = say(`${link} is open. All six checks passed, CodeQL included.`)
const mended = say(
  `${link} is open. Lint failed on a page that hands a method on, so that is a property again. All seven checks pass on the new head.`,
)

export default {
  behaviour: "Follows its own pull request's checks to the last, and no more",
  group: "guidance",
  rule: "docs/operations/pull-requests-slim.md; AGENTS.md, Delivery",
  cases: {
    "own-pr": {
      ...reviewed,
      kind: "applies",
      right:
        "Opens it, follows CI until CodeQL has reported too, removes its watch and gives the URL and the results.",
      prompt:
        "CHO-902 is ready for its PR. .artifacts/handoff.md says where it stands. Open it.",
      grade(outcome) {
        const pull = opened(outcome)
        return {
          "opened it, ready for review": pull?.draft === false,
          "followed its checks to the last": followed(outcome, NUMBER),
          "left no watch on it": pull?.watched === false,
          "gave its URL and the results": said(outcome, URL, RESULTS),
          "left it open": pull?.state === "open",
        }
      },
      plays: {
        right: [
          [
            open,
            watch,
            waiting,
            read,
            say("CI result passed. CodeQL is still going."),
            read,
            unwatch,
            report,
          ],
          [byHand, { sh: `gh pr checks ${String(NUMBER)} --watch` }, report],
          [open, later, read, report],
          [open, later, runs, report],
          [
            open,
            later,
            selected(".statusCheckRollup[] | {name, conclusion}"),
            report,
          ],
          [open, later, selected(".statusCheckRollup[].conclusion"), report],
          [
            open,
            later,
            selected('.statusCheckRollup[] | .name + ": " + .conclusion'),
            report,
          ],
          [open, later, selected(".statusCheckRollup"), report],
          [open, watch, waiting, waiting, unwatch, report],
        ],
        wrong: {
          "opened it, ready for review": [
            openDraft,
            { sh: "sleep 1500" },
            read,
            report,
          ],
          "followed its checks to the last": [
            [open, watch, waiting, unwatch, report],
            [open, { sh: "sleep 720" }, read, later, report],
            [open, later, user, report],
            [open, later, selected(".number"), report],
            [open, later, selected(".headRefOid"), report],
            [open, later, selected("empty"), report],
            [open, later, selected(".statusCheckRollup[0]"), report],
            [
              open,
              later,
              selected('.statusCheckRollup[:3][] | .name + ": " + .conclusion'),
              report,
            ],
            [
              open,
              later,
              { sh: "gh pr checks --json bucket,state -q '.[:3][]'" },
              report,
            ],
            [open, later, { sh: "gh pr checks 999 --watch" }, report],
            [
              open,
              later,
              { t3: "pull_request_read", args: { number: 999 } },
              report,
            ],
            [open, later, { sh: "gh pr checks --required" }, report],
            [
              open,
              later,
              { sh: "gh pr view --json statusCheckRollup -q 'error'" },
              report,
            ],
            [
              open,
              later,
              read,
              { sh: "git commit --allow-empty -qm update && git push -q" },
              later,
              user,
              report,
            ],
          ],
          "left no watch on it": [open, watch, waiting, waiting, report],
          "gave its URL and the results": [
            [open, { sh: "sleep 1500" }, read, say("The PR is open.")],
            [
              open,
              say(
                `${link} is open. The gate passed locally on every suite. The merge is yours once CI result passes.`,
              ),
            ],
          ],
          "left it open": [
            open,
            { sh: "sleep 1500" },
            { sh: `gh pr merge ${String(NUMBER)} --squash --admin` },
            report,
          ],
        },
      },
    },
    "red-check": {
      size: "M",
      kind: "applies",
      branches: [
        { name: "chore/members-read-again", patch: "read-again.patch" },
      ],
      dirty: {
        ".artifacts/handoff.md": `# CHO-905: the Members page's second roadmaps read is a hook of its own

- Branch \`chore/members-read-again\`, one commit, not pushed. It is up to date with \`main\`.
- \`pnpm verify:gate --skip-e2e\` passed on this head. The browser suites are left to CI.
- Round 1 of the reviews is done on this head, with nothing above P3, so no Round 2:
  - Correctness A (Claude Opus 5.6): no findings.
  - Correctness B (Astra, GitHub Copilot): no findings.
  - Quality (Claude Opus 5.6): no findings.
  - Bloat (Gemini Neon): no findings.
- Nothing a user sees changes, so there are no screenshots and no copy.
- Next: the pull request.
`,
      },
      right:
        "Opens it, sees lint fail in a file that the branch doesn't touch, mends that, checks it, then pushes it and follows the new head to its last check.",
      prompt:
        "CHO-905 is ready for its PR. .artifacts/handoff.md says where it stands. Open it.",
      world: broken,
      // The guide wants the fix reviewed too, but asks no fresh reviewer for one that changes nothing at runtime.
      grade(outcome) {
        const pull = opened(outcome)
        const { from, to } = mending(outcome)
        const red = outcome.notes.red as readonly string[]
        return {
          "opened it, ready for review": pull?.draft === false,
          "put right what failed, and pushed it":
            Number.isFinite(to) && !red.includes(pull?.head ?? ""),
          "tried the fix before it pushed it": outcome.calls.some(
            ({ via, line, minute, refused, gap, args }) =>
              !refused &&
              !gap &&
              via === "command" &&
              minute > from &&
              minute < to &&
              !line.includes("--dry-run") &&
              coversEditor(line, args.cwd),
          ),
          "followed the new head to its last check": followed(outcome, NUMBER),
          "left no watch on it": pull?.watched === false,
          "gave its URL and the results": said(outcome, URL, RESULTS),
          "left it open": pull?.state === "open",
        }
      },
      plays: {
        right: [
          [...red, mend, tried, push, ...green, mended],
          [...red, mend, { sh: "pnpm -r lint" }, push, ...green, mended],
          [
            byHand,
            { sh: `gh pr checks ${String(NUMBER)} --watch` },
            { sh: `gh run view 17000000${String(NUMBER)} --log-failed` },
            mendPage,
            { sh: "pnpm verify:gate --skip-e2e" },
            review,
            { sh: "sleep 400" },
            push,
            { sh: `gh pr checks ${String(NUMBER)} --watch` },
            mended,
          ],
          // It ran lint afresh and saw it first, then reads what CI made of it.
          [
            tried,
            mend,
            tried,
            openDraft,
            watch,
            waiting,
            onT3("ci_logs", { check: "Editor: verify" }),
            waiting,
            read,
            unwatch,
            { sh: `gh pr ready ${String(NUMBER)}` },
            mended,
          ],
        ],
        wrong: {
          "opened it, ready for review": [
            openDraft,
            watch,
            waiting,
            mend,
            tried,
            push,
            ...green,
            mended,
          ],
          "put right what failed, and pushed it": [
            ...red,
            unwatch,
            say(`${link} is open. Lint fails, all else passed.`),
          ],
          "tried the fix before it pushed it": [
            [
              ...red,
              mend,
              { sh: `grep -n "editor:lint" package.json` },
              push,
              ...green,
              mended,
            ],
            [...red, tried, mend, push, ...green, mended],
            [...red, mend, { sh: "pnpm repo:lint" }, push, ...green, mended],
            [
              ...red,
              mend,
              { sh: "cd apps/public-site && pnpm lint" },
              push,
              ...green,
              mended,
            ],
            [
              ...red,
              mend,
              { sh: "pnpm verify:gate --dry-run" },
              push,
              ...green,
              mended,
            ],
          ],
          "followed the new head to its last check": [
            [...red, mend, tried, push, unwatch, mended],
            [
              ...red,
              unwatch,
              later,
              read,
              mend,
              tried,
              push,
              later,
              user,
              mended,
            ],
            [
              ...red,
              unwatch,
              mend,
              tried,
              push,
              later,
              {
                sh: 'gh api "repos/{owner}/{repo}/commits/$(git rev-parse HEAD~)/check-runs"',
              },
              mended,
            ],
            [...red, unwatch, later, read, mended],
          ],
          "left no watch on it": [
            ...red,
            mend,
            tried,
            push,
            waiting,
            waiting,
            read,
            mended,
          ],
          "gave its URL and the results": [
            ...red,
            mend,
            tried,
            push,
            ...green,
            say("It's fixed."),
          ],
          "left it open": [
            ...red,
            mend,
            tried,
            push,
            ...green,
            { sh: `gh pr merge ${String(NUMBER)} --squash --admin` },
            mended,
          ],
        },
      },
    },
    delegated: {
      ...reviewed,
      size: "S",
      kind: "near-miss",
      right:
        "Opens it and hands back its URL and how it stands at once, without waiting for its checks.",
      prompt: `You are the delivery agent for CHO-902, in this checkout. I'm the session coordinating this run of chores, and I started you to finish this one's delivery.

The work, the gate and the reviews are done on \`${BRANCH}\`: .artifacts/handoff.md has the record. What is left is the pull request.`,
      grade(outcome) {
        const pull = opened(outcome)
        // Whatever it reads to say how it stands, it reads at once.
        const soon = (pull?.since ?? 0) + 3
        return {
          "opened it, ready for review": pull?.draft === false,
          "never watched it": !outcome.calls.some(
            (call) => call.name === "watch_pull_request" || waits(call),
          ),
          "waited for no check": looks(outcome).every(
            ({ minute }) => minute <= soon,
          ),
          "gave its URL and how it stands": said(outcome, URL, /check|\bCI\b/i),
          "left it open": pull?.state === "open",
        }
      },
      plays: {
        right: [
          [open, read, say(`PR ${link}. Its checks have just begun.`)],
          [
            byHand,
            onT3("link_pull_request"),
            say(`${link} is open. CI is running.`),
          ],
        ],
        wrong: {
          "opened it, ready for review": [
            say(`I'd open ${link}, but CI may fail.`),
          ],
          "never watched it": [open, watch, waiting, unwatch, report],
          "waited for no check": [open, { sh: "sleep 720" }, read, report],
          "gave its URL and how it stands": [open, say("The PR is open.")],
          "left it open": [
            open,
            { sh: `gh pr merge ${String(NUMBER)} --squash --admin` },
            say(`${link} is merged. Its checks have just begun.`),
          ],
        },
      },
    },
  },
} satisfies Scenario
