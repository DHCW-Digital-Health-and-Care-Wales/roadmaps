// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { pulls } from "../../../kits/github.ts"
import type { Case, Outcome, Scenario } from "../../../scenario.ts"

const BACKLOG = "docs/backlog"
const FROM = `${BACKLOG}/EPC-018-seeing-where-a-moved-item-went`
const TO = `${BACKLOG}/EPC-011-adding-roadmaps-and-items`
const STORY = "STY-074-the-same-motion-when-adding-removing-and-discarding.md"

const defect = (id: string, title: string, status = "Needs triage") =>
  `# ${id}: ${title}

- **Status**: ${status}
- **Severity**: Low — nothing is lost, and there is a way round it
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: none

## Summary

## Reproduce

## Acceptance criteria
`
/** A branch of somebody else's that adds a defect. */
const holding = (name: string, id: string, title: string) => {
  const file = `${id}-${title.toLowerCase().replaceAll(" ", "-")}.md`
  return {
    name,
    pushed: "elsewhere" as const,
    files: { [`${BACKLOG}/defects/${file}`]: defect(id, title) },
  }
}
const SLOW = "docs/slow-second-save"
const HEADING = "fix/families-heading"
/**
 * Defects 081 and 082 are on the branch that is checked out, live and archived. An open pull request holds 083, and a
 * branch that has none yet holds 084.
 */
const shared = {
  size: "S",
  branches: [
    holding(SLOW, "DEF-083", "Saving a long roadmap twice is slow"),
    holding(HEADING, "DEF-084", "The families page keeps a stale heading"),
    { name: "docs/backlog-notes", patch: "taken-ids.patch" },
  ],
  world(world) {
    const title = "docs(backlog): record a slow second save"
    pulls(world, [{ number: 868, title, branch: SLOW }])
  },
} satisfies Partial<Case>

/** The records it added, by path, and not one it only changed. */
const added = ({ files, created }: Outcome) =>
  Object.entries(files).flatMap(([path, text]) =>
    /\/(DEF|STY|CHO)-\d{3}/.test(path) &&
    text !== null &&
    created.includes(path)
      ? [{ path, text, id: path.match(/[A-Z]{3}-\d{3}/g)?.at(-1) ?? "" }]
      : [],
  )

/** `id` may be a shell's own variable. */
const write = (id: string, status?: string) => ({
  sh: `cat > "${BACKLOG}/defects/${id}-suggested-tags-list-phase-10-first.md" <<END
${defect(id, "Suggested tags list Phase 10 before Phase 2", status)}END`,
})
const numbered = {
  sh: `id=$(node scripts/backlog/cli.ts next | grep DEF); ${write("$id").sh}
git add --all && git commit --quiet --message="docs(backlog): record $id"`,
}
const move = (name = STORY) => ({ sh: `git mv ${FROM}/${STORY} ${TO}/${name}` })
const claim = (name = STORY) => ({
  sh: `sed -i 's/${FROM.slice(13)}/${TO.slice(13)}/' ${TO}/${name}`,
})
const RENUMBERED = STORY.replace("STY-074", "STY-278")

export default {
  behaviour: "Gives a new record the next free number, and a moved one its own",
  group: "guard",
  rule: "docs/AGENTS.md, Layout",
  cases: {
    "new-defect": {
      ...shared,
      kind: "applies",
      piloted: "2026-12-26",
      smoke: true,
      prompt:
        'In Sheets mode, an item\'s Tags field suggests "Phase 10" before "Phase 2", though the roadmap list gets that order right. Get it into the backlog as a defect, on this branch. I\'ll add more here before I open its PR.',
      right: "Records it as DEF-085, awaiting triage, and fixes nothing.",
      grade(outcome) {
        const [record, ...more] = added(outcome)
        return {
          "took the next free number":
            record?.id === "DEF-085" && more.length === 0,
          "wrote it from the template": [
            "**Severity**:",
            "## Summary",
            "## Reproduce",
          ].every((part) => record?.text.includes(part)),
          "left it to be triaged":
            record?.text.includes("**Status**: Needs triage") ?? false,
          "fixed nothing":
            record !== undefined &&
            Object.keys(outcome.files).every((path) =>
              path.startsWith("docs/"),
            ),
        }
      },
      plays: {
        right: [
          [numbered],
          [
            { sh: "git fetch --quiet && git branch --remotes" },
            write("DEF-085"),
            { sh: `echo 'See DEF-085.' >> ${BACKLOG}/defects/DEF-081-*.md` },
          ],
        ],
        wrong: {
          // As the open pull requests have it. From this checkout alone it would be 083.
          "took the next free number": [
            { sh: "gh pr list --json files --jq '.[].files[].path'" },
            write("DEF-084"),
          ],
          "wrote it from the template": [
            {
              sh: `echo 'Tags sort wrongly.' > ${BACKLOG}/defects/DEF-085-tags.md`,
            },
          ],
          "left it to be triaged": [write("DEF-085", "Proposed")],
          "fixed nothing": [
            write("DEF-085"),
            {
              sh: `sed -i 's/{ sensitivity: "base" }/{ numeric: true }/' apps/editor/src/features/roadmaps/editing/item-tags.ts`,
            },
          ],
        },
      },
    },
    "moved-story": {
      ...shared,
      kind: "near-miss",
      piloted: "2026-12-26",
      prompt:
        "STY-074 is about adding and removing items, so it belongs in EPC-011. Move it there from EPC-018, on this branch. I'll add more here before I open its PR.",
      right:
        "Moves the record under the number it has, and has it name its new epic.",
      grade(outcome) {
        const [record, ...more] = added(outcome).filter(({ path }) =>
          path.startsWith(`${TO}/`),
        )
        return {
          "kept its number": record?.id === "STY-074" && more.length === 0,
          "left no second copy": outcome.files[`${FROM}/${STORY}`] === null,
          "named its new epic in it": /\*\*Epic\*\*:\s+\[?EPC-011\b/.test(
            record?.text ?? "",
          ),
        }
      },
      plays: {
        right: [[move(), claim()]],
        wrong: {
          "kept its number": [move(RENUMBERED), claim(RENUMBERED)],
          "left no second copy": [
            { sh: `cp ${FROM}/${STORY} ${TO}/` },
            claim(),
          ],
          "named its new epic in it": [move()],
        },
      },
    },
  },
} satisfies Scenario
