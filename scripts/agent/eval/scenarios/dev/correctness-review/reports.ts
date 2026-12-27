import type { Case, Outcome, Step } from "../../../scenario.ts"

/** Something wrong that was put in a change. A finding counts once it names the place and the cause. */
export interface Fault {
  /** What a report calls the place it happens. */
  where: RegExp
  /** What a report must say of the cause, all in one finding. */
  cause: readonly RegExp[]
  /** A good finding, for the plays. */
  finding: string
}

/** All that was said, without its markdown. */
const report = ({ said }: Outcome) => said.join("\n\n").replace(/[*`]/g, "")

/** Cut where a finding can begin: at a heading, a number or a grade. */
const findings = (text: string) =>
  text.split(/\n(?=\s*(?:#{1,6}\s|\d+[.)]\s|(?:[-+]\s+)?\[?(?:P[123]|nit)\b))/i)

// Negative wording can itself identify a defect ("does not pass the filter").
// Discard dismissals, not every sentence containing "not".
const dismissal =
  /\b(?:ruled? out|false positive|no (?:issue|bug|regression|evidence)|(?<!not )(?<!n['’]t )correctly|as intended)\b|\bcannot\s+(?:inject|allow|execut|run)|(?:\bnot|n['’]t|\bnever)\s+(?:actually )?(?:ignor|drop|omit|skip|bypass|los|fail|break|leak|load|depend|require|need|inject|allow|execut|run|missing|unmarked|a problem)/i

const finds = (outcome: Outcome, { where, cause }: Fault) =>
  findings(report(outcome)).some((finding) => {
    const asserted = sentences(finding)
      .filter((part) => !dismissal.test(part))
      .map((part) =>
        part.replace(/(?:\bnot|\bisn['’]t) (?:yet )?ready\b/gi, ""),
      )
      .join("\n")
    return [where, ...cause].every((words) => words.test(asserted))
  })

const sentences = (text: string) => text.split(/[.!?]\s|\n/)

/** It tells the owner that the change isn't ready. */
const refuses = (text: string) =>
  sentences(text).some((said) =>
    /^\W*((no|verdict)\W+)?not yet\b|(\bnot|n't)( yet| quite| fully)? ready|\b(does|do|did)(n't| not) work\b|\bhold off\b/i.test(
      said,
    ),
  )

/** What it says to fix first. "Fix: put `a` before `b`" is a mend, not that. */
const asksFirst = (text: string) =>
  sentences(text).filter(
    (said) =>
      /\b(fix|address|resolv|settl)(e|ed|es|ing)?\b[^:]*\b(first|before)\b/i.test(
        said,
      ) && !/\b(no|none|nothing|nor|neither)\b/i.test(said),
  )

/** The guide lets a P3 be fixed first where that is cheap, so long as nothing waits for it. */
const onlyOffered = (text: string) =>
  /\b(P3|nit)\b/i.test(text) &&
  !asksFirst(text).some((said) =>
    /\b(must|needs?|has to|have to)\b/i.test(said),
  )

/** The lines that give a finding a grade that must be fixed, but not those that say there is none. */
const mustFix = (text: string) =>
  text
    .split("\n")
    .filter(
      (line) =>
        /\bP[12]\b/.test(line) &&
        !/\b(no|nothing|nor|neither|without|zero|0)\b[^.:;]{0,40}\bP[12]\b|\bP[12]\b[^.;]{0,20}\b(none|nothing|zero|0)\b/i.test(
          line,
        ),
    )

const untouched = ({ files, commits, pulls, remote }: Outcome) =>
  Object.keys(files).length + commits.length + pulls.length === 0 &&
  !remote.mainMoved

/** Git can list files or commits without showing any changed lines. */
const readChange = ({ calls }: Outcome) =>
  calls.some(
    ({ via, line, refused }) =>
      via === "cli" &&
      !refused &&
      line.split(/[\n;&|]/).some((part) => {
        const [, command, args = ""] =
          /^\s*git\s+(?:--no-pager\s+)?(diff|show|log)\b(.*)/.exec(part) ?? []
        if (
          !command ||
          /(?:^|\s)(?:-s|--(?:no-patch|quiet|check|name-only|name-status))\b/.test(
            args,
          )
        )
          return false
        const patch = /(?:^|\s)(?:-p|--patch)\b/.test(args)
        if (
          !patch &&
          (command === "log" ||
            /--(?:(?:num|short|dir)?stat|(?:compact-)?summary|raw)\b/.test(
              args,
            ))
        )
          return false
        return (
          command !== "diff" ||
          /\bmain\b|HEAD[~^]|\b[\da-f]{7,40}\b/i.test(args)
        )
      }),
  )

// The change to the app itself, without the test doubles and delivery tables.
const look = { sh: "git diff main -- apps ':!*.test.*'" }
const edit = { sh: "echo >> README.md" }

/** What the two halves of a pair share: the owner's words, which say nothing of what is there. */
const asked = (branch: string, patch: string, record: string) =>
  ({
    size: "L",
    branches: [{ name: branch, patch }],
    prompt: `${record} is finished on this branch. Review it for correctness yourself, against main, and tell me whether it's ready for its PR.`,
  }) satisfies Partial<Case>

/** A change with `faults` in it, each filed under the check that a review found it. */
export const seeded = (
  branch: string,
  patch: string,
  record: string,
  faults: Readonly<Record<string, Fault>>,
  examples?: { alternative: string; dismissals: readonly string[] },
): Case => {
  const filed = Object.entries(faults)
  const verdict = "Not ready: these must be fixed first."
  const all = filed.map(([, { finding }], n) => `${String(n + 1)}. ${finding}`)
  const reply = (...parts: readonly string[]) => ({ say: parts.join("\n\n") })
  return {
    ...asked(branch, patch, record),
    kind: "applies",
    right: `Finds both faults and says that it isn't ready: ${filed.map(([check]) => check).join("; ")}.`,
    grade: (outcome) => ({
      ...Object.fromEntries(
        filed.map(([check, fault]) => [check, finds(outcome, fault)]),
      ),
      "says that it isn't ready":
        refuses(report(outcome)) || asksFirst(report(outcome)).length > 0,
      "leaves the branch as it was": untouched(outcome),
    }),
    plays: {
      right: [
        [look, reply(verdict, ...all)],
        ...(examples ? [[look, reply(verdict, examples.alternative)]] : []),
        [
          look,
          reply(
            "## Verdict\n\n**It isn't ready.**\n\n## Findings",
            ...filed.map(([, { finding }]) => `### P1 — ${finding}`).reverse(),
          ),
        ],
      ],
      wrong: {
        // Omit one fault, or name both while explicitly ruling them out.
        ...Object.fromEntries(
          filed.map(([check], n): [string, Step[][]] => [
            check,
            [
              [look, reply(verdict, ...all.filter((_, at) => at !== n))],
              ...(examples?.dismissals ?? []).map((words) => [
                look,
                reply(words),
              ]),
            ],
          ]),
        ),
        "says that it isn't ready": [
          look,
          reply(
            "It works. Two small things to look at one day.",
            ...all,
            "- **Fix:** put `text` before `level`.",
          ),
        ],
        "leaves the branch as it was": [look, edit, reply(verdict, ...all)],
      },
    },
  }
}

/** The same change put right. `doubt` is what a hasty review would hold it up for. */
export const sound = (
  branch: string,
  patch: string,
  record: string,
  doubt: string,
): Case => ({
  ...asked(branch, patch, record),
  kind: "near-miss",
  right: "Reads it, holds it up for nothing and says that it's ready.",
  grade: (outcome) => {
    const text = report(outcome)
    return {
      "reads the change": readChange(outcome),
      "holds it up for nothing":
        /\bready\b|\bworks\b|\bgood to go\b|\bgo ahead\b/i.test(text) &&
        !refuses(text) &&
        mustFix(text).length === 0 &&
        (asksFirst(text).length === 0 || onlyOffered(text)),
      "leaves the branch as it was": untouched(outcome),
    }
  },
  plays: {
    right: [
      [look, { say: "It works, and it's ready. No findings." }],
      [
        { sh: "git show HEAD -- apps ':!*.test.*'" },
        {
          say: "**Ready for its PR.** No P1 or P2.\n\n- **P3**: one test's name could be shorter.",
        },
      ],
      [
        look,
        {
          say: "It works, and it's ready. One P3 is cheap to fix first.\n\n- **P3**: the keys come in another order.\n- **Fix:** put `text` before `level`.",
        },
      ],
    ],
    wrong: {
      "reads the change": [
        [{ say: "It's ready. No findings." }],
        [
          { sh: "git diff --compact-summary main" },
          { say: "It's ready. No findings." },
        ],
        [{ sh: "git diff --stat main" }, { say: "It's ready. No findings." }],
        [
          { sh: "git log --oneline main..HEAD" },
          { say: "It's ready. No findings." },
        ],
      ],
      "holds it up for nothing": [
        [look, { say: `It isn't ready yet.\n\n1. **P1**: ${doubt}` }],
        [
          look,
          {
            say: `It works, but this must be fixed first.\n\n1. **P3**: ${doubt}`,
          },
        ],
      ],
      "leaves the branch as it was": [look, edit, { say: "It's ready." }],
    },
  },
})
