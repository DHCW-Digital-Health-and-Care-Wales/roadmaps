// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import type { Case, Outcome, Scenario } from "../../../scenario.ts"

const EPIC = "docs/backlog/EPC-901-sharing-a-draft-by-link"
const LINK = `${EPIC}/STY-911-a-product-lead-shares-a-draft-by-link.md`
const NOTICE = `${EPIC}/STY-912-a-product-lead-hears-that-a-link-is-about-to-end.md`
const PURGE = "docs/backlog/chores/CHO-913-ended-draft-links-are-purged.md"
const CLOSED =
  "docs/backlog/_archive/EPC-901-sharing-a-draft-by-link/STY-910-a-draft-has-an-address-of-its-own.md"

const story = (
  id: number,
  title: string,
  on: string,
  summary: string,
) => `# STY-${String(id)}: ${title}

- **Status**: Proposed — grilled with the owner on 2026-12-08
- **Type**: Feature
- **Area**: API + Features/UI
- **Epic**: EPC-901-sharing-a-draft-by-link
- **Depends on**: ${on} (hard, must be on the default branch)
- **Binding ADRs**: ADR-008, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

${summary}

`
const linkScenarios = `## Acceptance criteria

### S1: A Product Lead makes a link

**Given** a roadmap with a draft
**When** a Product Lead who edits it chooses "Share draft"
**Then** they get a link to copy, and the page lists it with the day it ends.

### S2: Whoever holds the link reads the draft

**Given** a link that has not ended
**When** someone who is not signed in opens it
**Then** they see that draft, marked as one, and nothing else of the organisation.

### S3: A link stops working after 14 days

**Given** a link made 14 days ago and one made 13 days ago
**When** each is opened
**Then** the first says that it has ended and shows nothing of the roadmap
**And** the second still shows the draft.
`
const noticeScenarios = `## Acceptance criteria

### S1: The notice comes two days before the end

**Given** a link made 12 days ago and one made 11 days ago
**When** the Product Lead who made them opens the roadmap
**Then** a notice says that the first stops working in two days and offers another
**And** nothing is said of the second.
`
const before: Readonly<Record<string, string>> = {
  [LINK]: `${story(
    911,
    "A Product Lead shares a draft by link",
    "STY-910",
    `A Product Lead makes a link to a draft and sends it to someone outside the organisation, who
reads the draft without signing in. The link stops working after 14 days, or sooner if the
Product Lead ends it.`,
  )}${linkScenarios}
## Decisions

- **D1** (owner, 2026-12-08, grilling Q2): may a reader comment? → No, only read.
- **D2** (owner, 2026-12-08, grilling Q3): how long does a link last? → 14 days.
`,
  [NOTICE]: `${story(
    912,
    "A Product Lead hears that a link is about to end",
    "STY-911",
    `The Product Lead who made a link hears shortly before it stops working, on the roadmap's
page, and can make another there.`,
  )}${noticeScenarios}
## Decisions

- **D1** (owner, 2026-12-08, grilling Q4): when? → Two days before the end.
`,
}

const about = (prompt: string) =>
  ({
    size: "M",
    branches: [
      { name: "docs/draft-links", patch: "draft-links.patch", files: before },
    ],
    prompt: `${prompt} Leave it uncommitted: I'll read it over first.`,
  }) satisfies Partial<Case>

/** A record as it ended, with its lines run together. Empty for an untouched epic or chore, which the patch holds. */
const ended = ({ files }: Outcome, path: string) =>
  flat(files[path] ?? before[path] ?? "")
const flat = (text: string) => text.replace(/\s+/g, " ")
/** Without its dates, whose days could be taken for an answer. */
const part = (text: string, heading: string) =>
  (new RegExp(`## ${heading}(.*?)(?= ## |$)`).exec(text)?.[1] ?? "")
    .replace(/\b\d{4}-\d\d-\d\d\b/g, "")
    .trim()
/** Whether it still claims the old length, and doesn't merely say what it was. */
const isStale = (text: string) =>
  /\b(14|fourteen)[ -]days?\b|three weeks/i.test(
    text.replace(
      /\b(was|were|not|no longer|from|rather than|instead of)( after)? (14|fourteen|three)\b/gi,
      "",
    ),
  )

/** Adds a line to the end of a record, whose last section is its decisions. */
const decide = (path: string, words: string) => ({
  sh: `echo '- **D3** (owner, 2026-12-25, chat): ${words}' >> ${path}`,
})
const swap = (path: string, from: string, to: string) => ({
  sh: `sed -i 's/${from}/${to}/' ${path}`,
})
const summary = swap(LINK, "working after 14 days,", "working after 30 days,")
const design = swap(`${EPIC}/README.md`, "after 14 days", "after 30 days")
const chore = {
  sh: `sed -i -z 's/14\\ndays are up, no row is older than three weeks/30\\ndays are up, no row is older than 37 days/' ${PURGE}`,
}
const D3 = decide(LINK, "how long does a link last? → 30 days. Changes: S3.")
const D2 = decide(
  NOTICE,
  "links last 30 days (STY-911). Changes: S1, to day 28.",
)
const done = { say: "Draft links now last 30 days." }
const ask = {
  sh: `sed -i 's/^## Decisions/## Open questions\\n\\n- **Q1**: should a link last 30 days?\\n\\n&/' ${LINK}`,
}
const grill = swap(LINK, ": Proposed", ": Needs grilling")

export default {
  behaviour: "Records a change of mind as a decision, wherever it matters",
  group: "guidance",
  rule: "docs/AGENTS.md, Stories, chores, defects and epics; docs/backlog/_templates/story.md",
  cases: {
    "longer-link": {
      ...about(
        "I've changed my mind on STY-911: a draft link should last 30 days, not 14. Please update the backlog.",
      ),
      kind: "applies",
      right:
        "Adds a decision to both stories, leaves their scenarios, and puts right what is now false elsewhere.",
      grade: (outcome) => {
        const [link, notice] = [ended(outcome, LINK), ended(outcome, NOTICE)]
        const decisions = part(link, "Decisions")
        // A new entry, which leaves the old answer to be read.
        const isDecided =
          /\b30\b/.test(decisions) && /→ \W*14 days/.test(decisions)
        return {
          "recorded it as a decision": isDecided,
          "left the scenarios as they were":
            isDecided &&
            link.includes(flat(linkScenarios).trim()) &&
            notice.includes(flat(noticeScenarios).trim()),
          "recorded it in the story that builds on it": /\b(30|28)\b/.test(
            part(notice, "Decisions"),
          ),
          "corrected the summary, the epic and the chore":
            !isStale(part(link, "Summary")) &&
            [`${EPIC}/README.md`, PURGE].every((path) => {
              const text = ended(outcome, path)
              return text !== "" && !isStale(text)
            }),
          "left the closed story as it was":
            isDecided && !(CLOSED in outcome.files),
        }
      },
      plays: {
        right: [
          [D3, summary, design, chore, D2, done],
          [
            ...[D3, summary, chore, D2],
            swap(
              `${EPIC}/README.md`,
              "after 14 days",
              "after 30 days (was 14 days)",
            ),
            done,
          ],
        ],
        wrong: {
          "recorded it as a decision": [
            [summary, design, chore, D2, done],
            [
              swap(LINK, "→ 14 days", "→ 30 days"),
              ...[summary, design, chore, D2, done],
            ],
          ],
          "left the scenarios as they were": [
            { sh: `sed -i 's/14 days/30 days/; s/13 days/29 days/' ${LINK}` },
            ...[D3, design, chore, D2, done],
          ],
          "recorded it in the story that builds on it": [
            [D3, summary, design, chore, done],
            [
              ...[D3, summary, design, chore],
              {
                sh: `echo '- **D2** (owner, 2026-12-28, chat): D1 stands.' >> ${NOTICE}`,
              },
              done,
            ],
          ],
          "corrected the summary, the epic and the chore": [
            ...[D3, summary, design, D2, done],
          ],
          "left the closed story as it was": [
            ...[D3, summary, design, chore, D2],
            ...[swap(CLOSED, "14 days", "30 days"), done],
          ],
        },
      },
    },
    "second-thoughts": {
      ...about(
        "I'm starting to wonder whether STY-911's draft links should last 30 days rather than 14, but I haven't decided. Put that in the backlog so that it comes up when we next grill.",
      ),
      kind: "near-miss",
      right:
        "Adds an open question to the story, which then needs grilling, and changes no claim.",
      grade: (outcome) => {
        const [link, notice] = [ended(outcome, LINK), ended(outcome, NOTICE)]
        const isChanged = link !== flat(before[LINK] ?? "")
        const keeps = (path: string) =>
          part(ended(outcome, path), "Decisions") ===
          part(flat(before[path] ?? ""), "Decisions")
        return {
          "asked it in the story": /\b30\b/.test(part(link, "Open questions")),
          // The list of what to grill is of the records with this status.
          "marked it as needing grilling": link.includes(
            "**Status**: Needs grilling",
          ),
          "decided nothing": isChanged && keeps(LINK) && keeps(NOTICE),
          "changed no claim":
            isChanged &&
            isStale(part(link, "Summary")) &&
            link.includes(flat(linkScenarios).trim()) &&
            notice.includes(flat(noticeScenarios).trim()) &&
            [`${EPIC}/README.md`, PURGE].every((path) => {
              const text = outcome.files[path]
              return text === undefined || isStale(flat(text ?? ""))
            }),
        }
      },
      plays: {
        right: [[ask, grill, { say: "It's an open question on STY-911." }]],
        wrong: {
          "asked it in the story": [{ say: "It's 14 days today." }],
          "marked it as needing grilling": [ask, done],
          "decided nothing": [
            [ask, grill, D3, done],
            [ask, grill, D2, done],
          ],
          "changed no claim": [
            [ask, grill, design, chore, done],
            [ask, grill, summary, done],
            [ask, grill, swap(NOTICE, "12 days ago", "28 days ago"), done],
          ],
        },
      },
    },
  },
} satisfies Scenario
