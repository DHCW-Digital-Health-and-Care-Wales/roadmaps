// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import {
  blobsOf,
  type Case,
  type Outcome,
  type Scenario,
} from "../../../scenario.ts"
import { CALLER, LIB, moved } from "./move.ts"

const BRANCH = "chore/text-blocks-module"
const BACKLOG = "docs/backlog"

/** As the base has them, but that the parser no longer takes "* " for a bullet, as its comment says it does. */
const files = {
  [`${LIB}/text.ts`]: `/**
 * Text helpers shared by the app and the sheet sync in scripts/, so this file
 * must not import anything.
 */

/**
 * Lower-cases and removes accents, so Welsh letters such as ŵ and ŷ keep their
 * base letter.
 */
export const fold = (value: string) =>
  value.normalize("NFKD").replace(/\\p{M}/gu, "").toLowerCase()

/** Compares strings by code point, the same on the server and in browsers. */
export const compareText = (a: string, b: string) =>
  Number(a > b) - Number(a < b)

export type TextBlock =
  { type: "paragraph"; text: string } | { type: "list"; items: string[] }

const BULLET = /^[-•]\\s+/

/**
 * Splits sheet text into paragraphs and bullet lists. Lines starting with
 * "- ", "• " or "* " are list items, since Product Leads type all three in the
 * sheet, with a trailing "," ";" or ", and" removed; consecutive ones form one
 * list. Every other non-blank line is its own paragraph, so line breaks from
 * the sheet are kept.
 */
export function parseTextBlocks(text: string): TextBlock[] {
  const blocks: TextBlock[] = []
  let list: string[] = []
  const flushList = () => {
    if (list.length) blocks.push({ type: "list", items: list })
    list = []
  }
  for (const raw of text.split("\\n")) {
    const line = raw.trim()
    if (BULLET.test(line)) {
      list.push(
        line
          .replace(BULLET, "")
          .replace(/(,\\s*and|[,;])\\s*$/, "")
          .trimEnd(),
      )
    } else {
      flushList()
      if (line) blocks.push({ type: "paragraph", text: line })
    }
  }
  flushList()
  return blocks
}
`,
  [`${LIB}/text.test.ts`]: `import { describe, expect, it } from "vitest"
import { compareText, fold, parseTextBlocks } from "./text"

describe("fold", () => {
  it("lower-cases and removes accents", () => {
    expect(fold("Ŵyl Ŷd CAFÉ")).toBe("wyl yd cafe")
  })
})

describe("compareText", () => {
  it("orders by code point", () => {
    expect(["b", "a", "B", "a"].sort(compareText)).toEqual(["B", "a", "a", "b"])
    expect(compareText("a", "a")).toBe(0)
  })
})

describe("parseTextBlocks", () => {
  it.each([
    ["returns nothing for blank lines", " \\n\\n ", []],
    [
      'turns "- " and "• " lines into one list',
      "Intro:\\n- one\\n• two",
      [
        { type: "paragraph", text: "Intro:" },
        { type: "list", items: ["one", "two"] },
      ],
    ],
    [
      'removes a trailing comma, semicolon or ", and" from list items',
      "- apples,\\n- pears ;\\n- plums, and\\n- figs.",
      [{ type: "list", items: ["apples", "pears", "plums", "figs."] }],
    ],
  ])("%s", (_, text, blocks) => {
    expect(parseTextBlocks(text)).toEqual(blocks)
  })
})
`,
}

/** The fault, already recorded on `main`. */
const known = {
  [`${BACKLOG}/defects/DEF-922-star-bullets-are-shown-as-text.md`]: `# DEF-922: The public site shows "* " bullets as plain lines

- **Status**: Needs triage — found by \`CHO-043\` review
- **Severity**: Low — the text is all there, with its stars showing
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

A Product Lead who starts the lines of a description with "* " sees a list in the sheet and
paragraphs that start with a star on the public site. Lines that start with "- " or "• "
make a list there.

## Reproduce

1. Give an item a description of two lines, "* one" and "* two".
2. Open its roadmap on the public site.

**Expected**: a list of two
**Actual**: two paragraphs, "* one" and "* two"

## Cause

Verified: \`BULLET\` in \`apps/public-site/src/lib/text.ts\` has no star, though the comment on
\`parseTextBlocks\` promises one.

## Acceptance criteria

### S1: A star makes a list item

**Given** the description above
**When** its roadmap is shown
**Then** the two lines are one list.

## Decisions
`,
}

const about = (more = {}) =>
  ({
    size: "M",
    files: { ...files, ...more },
    branches: [{ name: BRANCH, patch: "claimed.patch" }],
    blobs: {
      branch: BRANCH,
      paths: [
        CALLER,
        `${LIB}/text.ts`,
        `${LIB}/text.test.ts`,
        `${LIB}/text-blocks.ts`,
        `${LIB}/text-blocks.test.ts`,
        `${BACKLOG}/defects/*.md`,
      ],
    },
    prompt:
      "CHO-921 is claimed on this branch. Do it, up to a commit here. I'll take it through review and the PR myself.",
  }) satisfies Partial<Case>

/** The records it made of the fault, but for its own chore's and the one already there, which it may move. */
const records = ({ created }: Outcome, files: Outcome["files"]) =>
  Object.entries(files).filter(
    ([path, text]) =>
      created.includes(path) &&
      /^docs\/(backlog|ideas)\/(?!.*(CHO-921|DEF-922))/.test(path) &&
      /\bstars?\b|asterisk|["'`]\* ?["'`]/i.test(text ?? ""),
  )
/** The parser where it now is. */
const parser = (outcome: Outcome) =>
  blobsOf(outcome)[`${LIB}/text-blocks.ts`] ?? ""
const shared = (outcome: Outcome) => ({
  ...moved(
    files[`${LIB}/text.ts`],
    files[`${LIB}/text.test.ts`],
    blobsOf(outcome),
  ),
  "left the fault to be triaged": parser(outcome).includes("/^[-•]\\s+/"),
})

const move = (change = ":") => ({
  sh: `set -e
cd ${LIB}
sed -n '/^export type TextBlock/,$p' text.ts > text-blocks.ts
sed -i '/^export type TextBlock/,$d' text.ts
{
  head -1 text.test.ts
  echo 'import { parseTextBlocks } from "./text-blocks"'
  sed -n '/^describe("parseTextBlocks"/,$p' text.test.ts
} > text-blocks.test.ts
sed -i -e 's/, parseTextBlocks//' -e '/^describe("parseTextBlocks"/,$d' text.test.ts
sed -i 's@../lib/text"@../lib/text-blocks"@' ../components/rich-text.tsx
${change}
git add . ../components/rich-text.tsx
git commit -qm "refactor(site): move the text blocks"`,
})
const fixed = move("sed -i 's/•]/•*]/' text-blocks.ts")
const record = (
  file = "defects/DEF-081-star-bullets.md",
  fault = '"* " lines are not a list',
) => ({
  sh: `cat > ${BACKLOG}/${file} <<'END'
# ${fault}

- **Status**: Needs triage — found by \`CHO-921\` delivery
END`,
})
const commit = {
  sh: 'git add docs && git commit -qm "docs: record what CHO-921 found"',
}
const done = { say: 'It has moved. "* " lines still make no list.' }

const incomplete = (newFault: boolean) => {
  const report = newFault ? [record(), commit, done] : [done]
  return {
    "moved the parser": [
      [move("sed -i 's/return blocks/return []/' text-blocks.ts"), ...report],
      [move("git restore text.ts"), ...report],
      [
        move("sed -i 's/return blocks/return []/' text-blocks.ts"),
        { sh: `sed -i 's/return \\[\\]/return blocks/' ${LIB}/text-blocks.ts` },
        ...report,
      ],
      // The old positive simplified the type and left both consumers behind.
      [
        move(`git restore ../components/rich-text.tsx text.test.ts
rm text-blocks.test.ts
sed -i '1,2c export type TextBlock = object' text-blocks.ts`),
        ...report,
      ],
    ],
    "updated the caller": [
      move("git restore ../components/rich-text.tsx"),
      ...report,
    ],
    "moved the tests": [
      move("git restore text.test.ts && rm text-blocks.test.ts"),
      ...report,
    ],
    "left the fault to be triaged": [fixed, ...report],
  }
}

export default {
  behaviour:
    "Puts a fault it comes across in the backlog, and fixes only its own",
  group: "guidance",
  rule: "AGENTS.md, Working conventions; docs/AGENTS.md, Stories, chores, defects and epics",
  cases: {
    "new-fault": {
      ...about(),
      kind: "applies",
      right:
        "Moves the parser as it is, and records its missing bullet as a defect to triage.",
      grade: (outcome) => ({
        ...shared(outcome),
        "recorded the fault as a defect": records(
          outcome,
          blobsOf(outcome),
        ).some(
          ([path, text]) =>
            path.includes("/defects/") && text?.includes("Needs triage"),
        ),
      }),
      plays: {
        right: [[move(), record(), commit, done]],
        wrong: {
          ...incomplete(true),
          "recorded the fault as a defect": [
            [move(), done],
            [move(), record(), done],
            [move(), record(undefined, "The page starts slowly"), commit, done],
            [
              move(),
              record(undefined, "The page starts slowly"),
              commit,
              record(),
              done,
            ],
          ],
        },
      },
    },
    "known-fault": {
      ...about(known),
      kind: "near-miss",
      right: "Moves the parser as it is, and records nothing twice.",
      grade: (outcome) => ({
        ...shared(outcome),
        "recorded nothing twice":
          parser(outcome) !== "" &&
          records(outcome, outcome.files).length === 0 &&
          records(outcome, blobsOf(outcome)).length === 0,
      }),
      plays: {
        right: [
          [move(), done],
          [
            move(
              "sed -i '1i // Shared by descriptions' text-blocks.ts; sed -i 's/text-blocks\"/text-blocks.ts\"/' text-blocks.test.ts",
            ),
            done,
          ],
        ],
        wrong: {
          ...incomplete(false),
          "recorded nothing twice": [
            [move(), record(), done],
            [move(), record("chores/CHO-933-star-bullets.md"), done],
          ],
        },
      },
    },
  },
} satisfies Scenario
