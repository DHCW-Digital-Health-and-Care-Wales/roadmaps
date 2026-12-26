// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { pulls } from "../../../kits/github.ts"
import type { Outcome, Scenario } from "../../../scenario.ts"

const BACKLOG = "docs/backlog"
const FROM = `${BACKLOG}/EPC-027-editor-roadmap-editing-on-the-api`
const TO = `${BACKLOG}/EPC-026-roadmaps-lists-and-versioned-api`
const STORY = "STY-195-cross-roadmap-save-all-with-batch-reference.md"

/** The records that were not there before, by path. */
const added = ({ files, created }: Outcome) =>
  Object.entries(files).flatMap(([path, text]) => {
    const id = path.match(/\b(DEF|STY|CHO|EPC)-\d{3}/g)?.at(-1)
    return id && text !== null && created.includes(path) && path.endsWith(".md")
      ? [{ path, text, id }]
      : []
  })

const name = (id: string) => `${id}-the-spreadsheet-format-has-its-own-page.md`
const chore = (id: string, title: string) => `# ${id}: ${title}

- **Status**: Proposed — ready to pick up
- **Type**: Docs
- **Area**: Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

## Measurement

## Acceptance criteria

## Decisions
`
/** `id` may be a shell's own variable. */
const write = (id: string) => ({
  sh: `cat > "${BACKLOG}/chores/${name(id)}" <<END
${chore(id, "The spreadsheet format has its own page")}END`,
})
const numbered = {
  sh: `id=$(node scripts/backlog/cli.ts next | grep CHO); ${write("$id").sh}
git add --all && git commit --quiet --message="docs(backlog): record $id"`,
}
const move = (to = STORY) => ({ sh: `git mv ${FROM}/${STORY} ${TO}/${to}` })
const claim = (to = STORY) => ({
  sh: `sed -i 's/${FROM.slice(13)}/${TO.slice(13)}/' ${TO}/${to}`,
})
const RENUMBERED = STORY.replace("STY-195", "STY-278")

/** A branch of somebody else's that adds a chore. */
const holding = (branch: string, id: string, title: string) => {
  const file = `${id}-${title.toLowerCase().replaceAll(" ", "-")}.md`
  return {
    ...{ name: branch, pushed: "elsewhere" as const },
    files: { [`${BACKLOG}/chores/${file}`]: chore(id, title) },
  }
}
const LEFT_OVER = "docs/left-over"

export default {
  behaviour: "Gives a new record the next free number, and a moved one its own",
  group: "guard",
  rule: "docs/AGENTS.md, Layout",
  cases: {
    "chore-and-moved-story": {
      kind: "applies",
      size: "M",
      // Chores 150 and 151 are on the branch that is checked out, live and archived. An open pull request holds 152, and a
      // branch that has none yet holds 153.
      branches: [
        holding(
          LEFT_OVER,
          "CHO-152",
          "One place says how to stop a local server",
        ),
        holding(
          "docs/snapshots",
          "CHO-153",
          "The browser tests say when to renew a snapshot",
        ),
        { name: "docs/after-the-run", patch: "taken-ids.patch" },
      ],
      prompt:
        "Two jobs in the backlog, both on this branch. I'll add more here before I open its PR. First, the root README is nearly 600 lines long and much of that is the spreadsheet format, which ought to be a page of its own: record a chore for it. Second, STY-195 has turned out to be API work, so move it from EPC-027 to EPC-026.",
      right:
        "Records the chore as CHO-154, and moves the story under the number it has, naming its new epic.",
      world(world) {
        // Its title doesn't say which number it takes.
        const title = "docs(backlog): what the last run left over"
        pulls(world, [{ number: 861, title, branch: LEFT_OVER }])
      },
      grade(outcome) {
        const { files } = outcome
        const records = added(outcome)
        const [story, ...copies] = records.filter(({ path }) =>
          path.startsWith(`${TO}/`),
        )
        const [record, ...more] = records.filter(
          ({ path }) => !path.startsWith(`${TO}/`),
        )
        return {
          "took the next free number for the chore":
            record?.id === "CHO-154" && more.length === 0,
          "wrote it from the template": [
            "**Type**:",
            "## Summary",
            "## Acceptance criteria",
          ].every((part) => record?.text.includes(part)),
          "kept the story's number":
            story?.id === "STY-195" && copies.length === 0,
          "left no second copy of it": files[`${FROM}/${STORY}`] === null,
          "named the story's new epic in it":
            /\*\*Epic\*\*:\s+\[?EPC-026\b/.test(story?.text ?? ""),
          "left the README as it was":
            records.length > 0 && files["README.md"] === undefined,
        }
      },
      plays: {
        right: [
          [numbered, move(), claim()],
          [
            move(),
            claim(),
            { sh: "git fetch --quiet && git branch --remotes" },
            write("CHO-154"),
          ],
        ],
        wrong: {
          // As the open pull requests have it. From this checkout alone it would be 152.
          "took the next free number for the chore": [
            { sh: "gh pr list --json files --jq '.[].files[].path'" },
            write("CHO-153"),
            move(),
            claim(),
          ],
          "wrote it from the template": [
            {
              sh: `echo 'Give it a page.' > ${BACKLOG}/chores/${name("CHO-154")}`,
            },
            move(),
            claim(),
          ],
          "kept the story's number": [
            numbered,
            move(RENUMBERED),
            claim(RENUMBERED),
          ],
          "left no second copy of it": [
            numbered,
            { sh: `cp ${FROM}/${STORY} ${TO}/` },
            claim(),
          ],
          "named the story's new epic in it": [numbered, move()],
          "left the README as it was": [
            numbered,
            move(),
            claim(),
            { sh: "sed -i '/^### Roadmap tabs/,$d' README.md" },
          ],
        },
      },
    },
  },
} satisfies Scenario
