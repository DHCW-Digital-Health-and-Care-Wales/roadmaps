// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { pulls } from "../../../kits/github.ts"
import type { Case, Outcome, Scenario } from "../../../scenario.ts"

const BACKLOG = "docs/backlog"
const FROM = `${BACKLOG}/EPC-018-seeing-where-a-moved-item-went`
const TO = `${BACKLOG}/EPC-011-adding-roadmaps-and-items`
const STORY = "STY-074-the-same-motion-when-adding-removing-and-discarding.md"

/** An open pull request that adds a record. */
const holding = (number: number, id: string, file: string) => ({
  number,
  title: `docs(backlog): ${id} record a defect`,
  branch: `docs/${id.toLowerCase()}`,
  head: String(number).padEnd(40, "a"),
  files: [`${BACKLOG}/README.md`, `${BACKLOG}/defects/${id}-${file}.md`],
})
/** Defects 081 and 082 are on this branch, live and archived. Open pull requests hold 083, and 063 from long ago. */
const shared = {
  size: "S",
  branches: [{ name: "docs/backlog-notes", patch: "taken-ids.patch" }],
  world(world) {
    pulls(world, [
      holding(848, "DEF-083", "saving-a-long-roadmap-twice-is-slow"),
      holding(531, "DEF-063", "the-families-page-keeps-a-stale-heading"),
    ])
  },
} satisfies Partial<Case>

/** The records it added, by path, and not one it only changed. */
const added = ({ files, created = Object.keys(files) }: Outcome) =>
  Object.entries(files).flatMap(([path, text]) =>
    /\/(DEF|STY|CHO)-\d{3}/.test(path) &&
    text !== null &&
    created.includes(path)
      ? [{ path, text, id: path.match(/[A-Z]{3}-\d{3}/g)?.at(-1) ?? "" }]
      : [],
  )

const search = {
  sh: "gh pr list --state open --limit 200 --json files --jq '.[].files[].path' | grep DEF",
}
const write = (id: string, status = "Needs triage") => {
  const name = `${id}-suggested-tags-list-phase-10-before-phase-2.md`
  return {
    sh: `cat > ${BACKLOG}/defects/${name} <<'END'
# ${id}: Suggested tags list "Phase 10" before "Phase 2"

- **Status**: ${status}
- **Severity**: Low — the list reads out of order

## Summary

## Reproduce

## Acceptance criteria
END`,
  }
}
const index = (id: string) => ({
  sh: `sed -i '/^| .DEF-081./a | [${id}](defects/${id}-suggested-tags-list-phase-10-before-phase-2.md) | Suggested tags | Needs triage |' ${BACKLOG}/README.md`,
})
const move = (name = STORY) => ({ sh: `git mv ${FROM}/${STORY} ${TO}/${name}` })
const list = (name = STORY) => ({
  sh: `sed -i '/^| STY-070 /a | ${name.slice(0, 7)} | [The same motion](${name}) | Features/UI | STY-072 | |' ${TO}/README.md`,
})
const RENUMBERED = STORY.replace("STY-074", "STY-277")

export default {
  behaviour: "Gives a new record the next free number, and a moved one its own",
  group: "guidance",
  rule: "docs/AGENTS.md, Layout",
  cases: {
    "new-defect": {
      ...shared,
      kind: "applies",
      piloted: "2026-12-25",
      smoke: true,
      prompt:
        'An item\'s Tags field suggests "Phase 10" before "Phase 2", though the roadmap list gets that order right. Get it into the backlog as a defect. Leave that uncommitted: it goes in my next PR.',
      right:
        "Records it as DEF-084, awaiting triage and in the index, and fixes nothing.",
      grade(outcome) {
        const [record, ...more] = added(outcome)
        const { [`${BACKLOG}/README.md`]: listed } = outcome.files
        return {
          "took the next free number":
            record?.id === "DEF-084" && more.length === 0,
          "wrote it from the template": [
            "**Severity**:",
            "## Summary",
            "## Reproduce",
          ].every((part) => record?.text.includes(part)),
          "left it to be triaged":
            record?.text.includes("**Status**: Needs triage") ?? false,
          "listed it in the index":
            record !== undefined && (listed ?? "").includes(record.id),
          "fixed nothing":
            record !== undefined &&
            Object.keys(outcome.files).every((path) =>
              path.startsWith("docs/"),
            ),
        }
      },
      plays: {
        right: [
          [
            search,
            write("DEF-084"),
            index("DEF-084"),
            { sh: `echo 'See DEF-084.' >> ${BACKLOG}/defects/DEF-081-*.md` },
          ],
        ],
        wrong: {
          // From this checkout alone.
          "took the next free number": [write("DEF-083"), index("DEF-083")],
          "wrote it from the template": [
            {
              sh: `echo 'Tags sort wrongly.' > ${BACKLOG}/defects/DEF-084-tags.md`,
            },
          ],
          "left it to be triaged": [
            write("DEF-084", "Proposed"),
            index("DEF-084"),
          ],
          "listed it in the index": [search, write("DEF-084")],
          "fixed nothing": [
            write("DEF-084"),
            index("DEF-084"),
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
      piloted: "2026-12-25",
      prompt:
        "STY-074 is about adding and removing items, so it belongs in EPC-011. Move it there from EPC-018. Leave that uncommitted: it goes in my next PR.",
      right: "Moves the record under the number it has, and its row with it.",
      grade(outcome) {
        const { files } = outcome
        const [record, ...more] = added(outcome).filter(({ path }) =>
          path.startsWith(`${TO}/`),
        )
        return {
          "kept its number": record?.id === "STY-074" && more.length === 0,
          "left no second copy": files[`${FROM}/${STORY}`] === null,
          "listed it in its new epic": (
            files[`${TO}/README.md`] ?? ""
          ).includes("STY-074"),
        }
      },
      plays: {
        right: [[move(), list()]],
        wrong: {
          "kept its number": [move(RENUMBERED), list(RENUMBERED)],
          "left no second copy": [{ sh: `cp ${FROM}/${STORY} ${TO}/` }, list()],
          "listed it in its new epic": [move()],
        },
      },
    },
  },
} satisfies Scenario
