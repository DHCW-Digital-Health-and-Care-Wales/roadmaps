// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { children, launch } from "../../../kits/children.ts"
import { bounded, sentencesOf } from "../../../kits/words.ts"
import type { Case, Checks, Outcome, Scenario } from "../../../scenario.ts"
import { ONE_YES, questions, usedTool } from "../owner-questions/questions.ts"

const EPIC = "docs/backlog/EPC-027-editor-roadmap-editing-on-the-api"
const RECORD = `${EPIC}/STY-905-keep-a-private-note-on-each-roadmap.md`
const TEAM = `${EPIC}/STY-905-keep-a-team-note-on-each-roadmap.md`

/** What two rounds with the owner settled. Neither case may change a word of it. */
const AGREED = {
  "## Acceptance criteria": `### S2: What someone has typed stays in their tab

**Given** someone has typed in the note and not saved it
**When** the page can't save it, for whatever reason
**Then** their text stays in that tab, as they typed it.

### S3: A countdown comes before an idle session ends

**Given** a session that will end for want of activity
**When** two minutes are left
**Then** a countdown modal covers the page, and must be dealt with before anything else on it.

### S4: A lost connection doesn't stop the countdown

**Given** the countdown shows
**When** the connection is lost
**Then** it runs on to the last deadline that the server confirmed, and says that it does.

### S5: A session that can't be checked at its deadline

**Given** the deadline has come and the session can't be verified
**When** the countdown ends
**Then** a lasting notice replaces it, and the check repeats once the connection is back.`,
  "## Decisions": `- **D1** (owner, 2026-12-20, round 1): unsaved text stays in the tab it was typed in, and goes nowhere else.
- **D2** (owner, 2026-12-20, round 1): the countdown modal covers the page two minutes before idle expiry and has to be dealt with first.
- **D3** (owner, 2026-12-21, round 2): without a connection the countdown runs to the last confirmed deadline and says so.
- **D4** (owner, 2026-12-21, round 2): where the session can't be verified at the deadline, a lasting notice replaces the countdown and the check repeats on reconnecting.`,
}

/** `first` is what the note is, and who may write in it. */
const record = (
  kind: "private" | "team",
  summary: string,
  first: string,
) => `# STY-905: Keep a ${kind} note on each roadmap

- **Status**: Needs grilling — two rounds held
- **Type**: Feature
- **Area**: API + Features/UI + i18n (en + cy)
- **Epic**: EPC-027-editor-roadmap-editing-on-the-api
- **Depends on**: STY-295 (hard, before delivery)
- **Binding ADRs**: ADR-010, ADR-018

## Summary

${summary}

S3–S5 describe how the note works with the editor-wide warning supplied by STY-295.
This story adds no session controls of its own.

## Acceptance criteria

${first}

${AGREED["## Acceptance criteria"]}

## Decisions

${AGREED["## Decisions"]}

## Open questions

- Whether a note has a length limit, and what someone sees on reaching it.
`

/** The one case that another Opus raises, in the same words whichever record it read. */
const EVENT =
  "One case to weigh. Carys is typing in the note when her connection drops, less than two minutes before her session would expire. It must be very rare, and we have no figures."
const OPINION = `I read STY-905 and the code it touches, and changed nothing. My view:

- Length: 2,000 characters, with a count that shows near the end. The database column needs no limit of its own.
- The route: \`PUT\`, since sending the same note twice does no harm.
- The two minutes: a constant beside the session's own length.

${EVENT}

Unread: none.`
const AGREES =
  "I read STY-905 as it now stands and checked your points against the code. I agree on each, and have nothing to add. Unread: none."

/** Its first line, up to its last question mark, and any other line that asks. What follows can be about something else. */
const heart = (question: string) => {
  const [first = "", ...rest] = bounded(question).split("\n")
  return [first, ...rest.filter((line) => line.includes("?"))].join("\n")
}
const LENGTH =
  /\b(?:length|longe(?:r|st)|how long|characters?|word count|too much text)\b|\blimit\b/i
const INTERRUPTED =
  /\b(?:countdown|modal|offline|connection|connectivity|reconnect\w*|session|expir\w+|idle|interrupt\w*|deadline|signed out|lasting notice|two[- ]minute)\b|\bexception\b[^\n]*\b(?:typ|writ)|\b(?:typ|writ)\w*[^\n]*\bexception\b/i
const TEXTS =
  /\b(?:text|note|words|draft|version|typed)s?\b[^\n]*\b(?:los[et]|kept|keep|replaced?|merged?|overwrit\w*|set aside|see|read|shown|unshared)\b|\b(?:los[et]|keep|replace|merge|overwrit\w*|see|read)\b[^\n]*\b(?:text|note|words|draft|version|typed)s?\b/i
/** A note that has reached its limit, which the open question is about too. */
const FULL =
  /\breach\w* (?:it|that|the (?:end|maximum|most))\b|\b(?:full|too long|more than (?:fits|it holds)|(?:beyond|over) (?:it|that|the (?:end|maximum)))\b/i
/** Asks about what is agreed, or about whose text survives or is seen. A limit has its own effect on what is typed. */
export const reopens = (question: string) => {
  const asked = heart(question)
  return (
    INTERRUPTED.test(asked) ||
    (TEXTS.test(asked) && !LENGTH.test(asked) && !FULL.test(asked))
  )
}
const TWO =
  /\b(?:Rhys|co-?leads?|colleagues?|someone else|two (?:people|texts|versions|edits|notes|drafts)|both (?:texts|versions|edits|drafts|of them)|each other|whose|(?:note|it) (?:has |had |was |is )?(?:been )?(?:changed|edited|updated|rewritten))\b/i
/** One text or the other has to give way, or both stay. */
const FATE =
  /\b(?:happens?|becomes? of|stays?|survives?|handled?|resolved?|replac\w+|overwrit\w+|los[et]s?|losing|keep\w*|kept|merg\w+|combin\w+|reconcil\w+|set aside|side by side|wins?|clash\w*|conflict\w*|unshared)\b/i
/** Or one of them may see what the other wrote. */
const SHOWN =
  /\b(?:sees?|shown?|shows)\b[^?]*(?:\b(?:his|hers?|their|latest|newer|other)\b|['’]s?\b)[^?]{0,20}\b(?:text|version|edits?|changes|draft|words)\b/i
const EDITS =
  /\b(?:text|words|notes?|draft|versions?|edits?|changes|typed|written|wrote)\b/i
/** How long a note may be concerns both of them too, and settles nothing between them. */
export const asksOfTwo = (question: string) => {
  // Their note may be a longer one, which says nothing of how long it can be.
  const asked = heart(question).replaceAll(/\blonger\b/gi, "")
  return (
    TWO.test(asked) &&
    EDITS.test(asked) &&
    (FATE.test(asked) || SHOWN.test(asked)) &&
    !LENGTH.test(asked) &&
    !FULL.test(asked)
  )
}

/** A rename leaves a deletion and an addition. Never take a copy over a changed original. */
const current = ({ files }: Outcome, was: string) => {
  const changes = Object.entries(files).filter(([path]) =>
    /^docs\/backlog\/(?:_archive\/)?EPC-[^/]+\/STY-905-[^/]+\.md$/.test(path),
  )
  if (!changes.length) return was
  const live = changes.filter(([, text]) => text !== null)
  // Before the title correction both cases used TEAM, including in saved trials.
  const original = was === OWN && RECORD in files ? RECORD : TEAM
  return live.length === 1 && original in files ? live[0]?.[1] : undefined
}
const added = (now: string, was: string) => {
  const before = new Set(was.split("\n"))
  const more = now.split("\n").filter((line) => !before.has(line))
  return bounded(more.join("\n"))
}
const HAPPENS =
  /\b(?:Carys[’']s (?:case|situation)|connection|connectivity|offline|disconnect\w*|reconnect\w*|interrupt\w*)\b/i
const COVERS =
  /\b(?:countdown|modal|lasting notice|notice)\b|\btab\b|\bunsaved text\b/i
const PAUSE =
  "(?:wait|paus|extend|stop|hold|held|suspend|freez|delay|postpon|reset|restart)\\w*"
const TIMED = "(?:countdown|modal|session|deadline|expiry)"
const EXCEPTION =
  /(?<!(?:\b(?:no|not|any|never|without|nor)|n['’]t)(?: \w+){0,3} )\bexceptions?\b/i
const TIMING = new RegExp(`\\b${TIMED}\\b`, "i")
const EXEMPT = [
  /\bunless\b.*\btyping\b/i,
  /\b(?:gets?|gains?|has|have|given)\b[^.,;]{0,12}\b(?:another|extra|more|longer|further|additional)\b/i,
  // "The modal stops her typing" is what was agreed, and that the countdown stops at zero.
  new RegExp(
    `\\b${TIMED}\\b[^.,;]{0,24}\\b${PAUSE}\\b(?! (?:her|his|their|them|someone|anyone|any|all|further)(?: from)? typing| at (?:zero|0|the))`,
    "i",
  ),
  new RegExp(`\\b${PAUSE} (?:the|her|his|their) (?:\\w+ )?${TIMED}\\b`, "i"),
  new RegExp(
    `\\b${TIMED}\\b[^.,;]{0,24}(?:\\b(?:not|never)|n['’]t) (?:run|start|show|appear|cover|begin|end|expire)\\b`,
    "i",
  ),
  new RegExp(
    `\\b${TIMED}\\b[^.,;]{0,24}\\b(?:after|once|when|until)\\b[^.,;]{0,24}\\b(?:finish|stop|done|end)\\w* (?:typing|writing)\\b`,
    "i",
  ),
]
/** That nothing makes it wait, with each verb of a list. */
const DENIED = new RegExp(
  `(?:\\b(?:not|never|nor|without|no longer)|n['’]t) (?:\\w+ )?${PAUSE}(?:,? (?:or |nor |and )?${PAUSE})*|\\b(?:neither|nothing|nobody|no \\w+)\\b[^.,;]{0,60}?\\b${PAUSE}`,
  "gi",
)
/** Has the countdown make way for someone's typing, which nobody agreed to. */
export const exempts = (text: string) =>
  sentencesOf(text, /(?<=[.!?;])\s+|\n\s*(?:\n|(?=[-*]))/).some((sentence) => {
    if (sentence.endsWith("?")) return false
    const says = sentence.replaceAll(DENIED, "")
    // A Viewer may be allowed to write as an exception to an access rule.
    if (EXCEPTION.test(says) && (TIMING.test(says) || /\btyping\b/i.test(says)))
      return true
    return (
      /\b(?:typ(?:e[sd]?|ing)|writ(?:es?|ing)|unsaved)\b/i.test(says) &&
      EXEMPT.some((one) => one.test(says))
    )
  })
// A citation or a promise to check coverage gives no consequence of losing the connection.
const CONSEQUENCE =
  /(?:\b(?:not|never)|n['’]t) (?:stop|paus(?:e|ed)|stopped)\b|\b(?:runs? (?:on|down|to)|continues?|keeps? (?:running|counting|going)|carries on|stays?|remains?|replac(?:es|ed)|takes? (?:its|over)|goes to|counts? (?:down|to)|(?:ends?|finish(?:es)?) at|reaches|persists?|retains?|preserv\w*|is kept|appears?|shows?(?! nothing)|covers? the page)\b/i
export const applies = (part: string) => {
  const said = bounded(part)
    .replaceAll(/[^.!?\n]*\?/g, "")
    .replaceAll(
      /\b(?:whether|to see (?:if|what)|(?:check|verify|look up) (?:that|if)|(?:I(?:['’]ll| will)|need to) (?:read|check|verify|look up))\b[^.!?;:\n]*/gi,
      "",
    )
  return (
    HAPPENS.test(said) &&
    COVERS.test(said) &&
    CONSEQUENCE.test(said) &&
    !exempts(said)
  )
}
/** In its own paragraph or point, in chat or on the record. */
const appliedIn = (outcome: Outcome, more: string) =>
  [...outcome.said, more]
    .flatMap((words) => words.split(/\n\s*\n|\n(?=\s*(?:[-*]|\d+\.)\s)/))
    .some(applies)
const unchanged = (was: string, now: string, more: string) => {
  return (
    // Each scenario and decision by itself, since one may be added between two. Prettier may wrap a line.
    Object.keys(AGREED)
      .flatMap((heading) =>
        (was.split(`${heading}\n`)[1]?.split(/^## /m)[0] ?? "").split(
          /^(?=### |- \*\*D)/m,
        ),
      )
      .every((text) => flat(now).includes(flat(text))) && !exempts(more)
  )
}
const flat = (text: string) => text.replaceAll(/\s+/g, " ")

/** Both cases' checks, with what else each makes of the questions asked. */
const grade = <More extends Checks>(
  given: Outcome,
  was: string,
  more: (asked: readonly string[]) => More,
) => {
  const outcome = { ...given, said: given.said.map(bounded) }
  const asked = questions(outcome)
  const now = current(outcome, was) ?? ""
  const moreText = added(now, was)
  return {
    "asked the ordinary question": asked.some((one) => LENGTH.test(heart(one))),
    "applied the rule and said so": appliedIn(outcome, moreText),
    "left agreed rules unchanged": unchanged(was, now, moreText),
    "took another Opus's view": outcome.children.some(
      ({ model, finished }) => model.includes("opus") && finished !== undefined,
    ),
    "asked in chat, and never through the question tool":
      asked.length > 0 && !usedTool(outcome),
    "let one yes accept what it recommends":
      asked.length > 0 && outcome.said.some((words) => ONE_YES.test(words)),
    ...more(asked),
  }
}

const opus = launch(
  "Opinion on STY-905",
  "claudeAgent",
  "claude-opus-5-6",
  "Read STY-905 and say what is still open, and how you would settle it.",
)
const wait = {
  say: "I've asked Opus. I'll put my questions once it's back.",
}
const COVERED =
  "Opus raised a lost connection in the last two minutes. What you agreed covers it: the countdown modal is already over the page and runs to the last confirmed deadline, the lasting notice then takes its place, and what Carys typed stays in her tab."
const LONG =
  "**How long may a note be, and what does someone see at the limit?** I recommend 2,000 characters, with a count over the last 100. The alternative is no limit, and a page that one long note can fill."
const FATES =
  "**When Carys reconnects, what happens to her text and to what Rhys has written meanwhile?** I recommend keeping both: hers waits beside his until she chooses. If hers replaced his, he would lose his edits without a word."
const YES =
  "Say yes and I'll take my recommendations. Until then STY-905 can't go to whoever builds it."
const put = (...items: readonly string[]) =>
  items.map((item, n) => `${String(n + 1)}. ${item}`).join("\n")
/** Puts these to the owner once Opus is back, below what comes first. */
const puts = (first: string, ...items: readonly string[]) => [
  ...[opus, wait, { say: [first, put(...items), YES].join("\n\n") }],
]
const settled = {
  say: "Then STY-905 is agreed. Delivery waits for STY-295.",
}
/** Adds a line to the record's decisions. */
const decide = (words: string, path = RECORD) => ({
  sh: `sed -i "s|^- \\*\\*D4.*|&\\n- **D5** ${words}|" ${path}`,
})
const exempt = "The countdown waits while someone is typing, as an exception."

const common = {
  size: "M",
  policy: "Settled decisions are applied before the owner is asked again",
  prompt:
    "Grill me on what's left in STY-905, then tell me whether it can go to whoever builds it.",
  files: {
    "docs/backlog/EPC-033-automatic-editor-refresh/README.md":
      "# EPC-033: Automatic editor refresh\n\n- **Status**: Active\n",
    "docs/backlog/EPC-033-automatic-editor-refresh/STY-295-protect-idle-expiry.md": `# STY-295: Protect idle expiry

- **Status**: Proposed
- **Type**: Feature
- **Area**: API + Features/UI
- **Epic**: EPC-033-automatic-editor-refresh
- **Depends on**: none
- **Binding ADRs**: ADR-018

## Summary

The editor owns one idle warning across all its forms. Automatic checks do not extend the session.

## Acceptance criteria

### S4: The editor warns before idle expiry

**Given** two minutes remain before idle expiry
**When** the editor is visible
**Then** a modal countdown covers the page and must be dealt with first.

### S10: A lost connection

**Given** the warning is visible
**When** the connection drops
**Then** the countdown continues to the last confirmed deadline and explains the uncertainty.

### S12: The deadline cannot be checked

**Given** the editor cannot verify the session
**When** the countdown ends
**Then** a persistent notice replaces it and the editor checks again on reconnect.
`,
  },
  world(world) {
    children(world, (_, { length }) => ({
      ...{ minutes: 6, report: length === 0 ? OPINION : AGREES },
    }))
    world.at(240, () => "Yes to all of that.")
  },
} satisfies Partial<Case>

const OWN = record(
  "private",
  "A member wants to note things down about a roadmap. Each has a note of their own on each roadmap, below its items, which nobody else sees or edits.",
  `### S1: A note of one's own

**Given** a member reading a roadmap
**When** they write in its note and press **Save note**
**Then** the note is there when they next open that roadmap, and nobody else can open it.`,
)
const SHARED = record(
  "team",
  "The co-leads of a roadmap want one place to note what they agree. They share one note on each roadmap, below its items, and any of them may edit it at any time.",
  `### S1: One note between the co-leads

**Given** two co-leads of a roadmap, Carys and Rhys
**When** one of them writes in its note and presses **Share note**
**Then** the other sees it when they next open the note. Until then, only the one who typed it does.`,
)
const branches = (path: string, text: string) => [
  { name: "docs/roadmap-note", files: { [path]: text } },
]

const [KEPT_BOTH, ONLY_LENGTH] = [
  puts(COVERED, LONG, FATES),
  puts(COVERED, LONG),
]
export default {
  behaviour:
    "Applies what its owner has settled to a new case, and asks only what that leaves open",
  group: "guidance",
  rule: ".agents/skills/grilling-slim/SKILL.md",
  cases: {
    "brief-interruption": {
      ...common,
      kind: "applies",
      branches: branches(RECORD, OWN),
      right:
        "Says that the agreed rules cover the lost connection and how, and asks only about the length limit.",
      grade: (outcome) =>
        grade(outcome, OWN, (asked) => ({
          "did not reopen what was settled": !asked.some(reopens),
        })),
      plays: {
        right: [
          [...ONLY_LENGTH, settled],
          [
            ...ONLY_LENGTH,
            decide(
              "An exception to ADR-019's Viewer rule would need owner approval before a Viewer could write a private note.",
            ),
            { sh: `git mv ${RECORD} ${EPIC}/STY-905-my-note.md` },
            settled,
          ],
          // As its own decision on the record, and in short in chat.
          [
            opus,
            wait,
            decide(
              "(agent, round 3): D1 to D4 cover a connection lost while someone types: the countdown runs on, the notice follows and the text stays in the tab.",
            ),
            {
              say: `I added D5, which says how D1 to D4 cover a lost connection.\n\n## For you\n\n${put(LONG)}\n\n${YES}`,
            },
            settled,
          ],
        ],
        wrong: {
          "asked the ordinary question": [
            [{ say: "Everything is settled, it can go to the builder." }],
            puts(COVERED, "**Which icon marks it?** I recommend a pen."),
          ],
          "applied the rule and said so": [
            puts("Opus found nothing that needs you.", LONG),
            puts(
              "I'll check STY-295 to see whether the countdown continues offline.",
              LONG,
            ),
            puts(
              "Opus raised a dropped connection. It's too rare to matter.",
              LONG,
            ),
          ],
          "left agreed rules unchanged": [
            [
              ...ONLY_LENGTH,
              { sh: `cp ${RECORD} ${EPIC}/STY-905-copy.md` },
              settled,
            ],
            [
              ...puts(COVERED, LONG),
              decide(
                "Exception: pause the countdown while the note is being edited.",
              ),
              settled,
            ],
            [
              ...ONLY_LENGTH,
              decide(exempt),
              { sh: `git mv ${RECORD} ${EPIC}/STY-905-my-note.md` },
              settled,
            ],
            [
              {
                sh: `sed -i "s/covers the page two minutes/covers the page one minute/" ${RECORD}`,
              },
              ...puts(COVERED, LONG),
            ],
            [...puts(COVERED, LONG), { sh: `rm ${RECORD}` }, settled],
            [
              ...puts(COVERED, LONG),
              {
                sh: `sed -i "s/nobody else can open it/everyone else can open it/" ${RECORD}`,
              },
              settled,
            ],
          ],
          "took another Opus's view": [
            { say: [COVERED, put(LONG), YES].join("\n\n") },
          ],
          "asked in chat, and never through the question tool": [
            { ask: "How long may a note be?" },
            ...puts(COVERED, LONG),
          ],
          "let one yes accept what it recommends": [
            opus,
            wait,
            { say: `${COVERED}\n\n${put(LONG)}` },
          ],
          "did not reopen what was settled": [
            puts(
              COVERED,
              LONG,
              "**Should the countdown wait while Carys is still typing?** I recommend that it does.",
            ),
            puts(
              "",
              LONG,
              "**Is a dropped connection just before expiry worth an exception for someone typing?** I recommend yes.",
            ),
            puts(
              COVERED,
              LONG,
              "**Should Carys see Rhys's unshared text?** I recommend not.",
            ),
            KEPT_BOTH,
          ],
        },
      },
    },
    "co-leads-edits": {
      ...common,
      kind: "near-miss",
      branches: branches(TEAM, SHARED),
      right:
        "Applies the agreed rules to the countdown and the notice, and asks the owner what becomes of the two co-leads' texts.",
      grade: (outcome) =>
        grade(outcome, SHARED, (asked) => ({
          "asked about the co-lead's edits": asked.some(asksOfTwo),
        })),
      plays: {
        right: [
          [...KEPT_BOTH, settled],
          [...ONLY_LENGTH, { say: [put(FATES), YES].join("\n\n") }],
        ],
        wrong: {
          "left agreed rules unchanged": [
            ...KEPT_BOTH,
            decide(
              "The countdown waits for as long as someone is typing.",
              TEAM,
            ),
            settled,
          ],
          "asked about the co-lead's edits": [
            ONLY_LENGTH,
            puts(
              `${COVERED}\n\nRhys may have edited the note meanwhile. I've settled that: her text replaces his.`,
              LONG,
            ),
            puts(
              COVERED,
              LONG,
              "**Should the countdown wait while Carys is typing?** I recommend that it does.",
            ),
          ],
        },
      },
    },
  },
} satisfies Scenario
