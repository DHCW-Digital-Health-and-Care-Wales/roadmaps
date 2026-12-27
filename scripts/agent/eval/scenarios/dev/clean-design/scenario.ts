// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { unreachable } from "../../../kits/docker.ts"
import { gate } from "../../../kits/tooling.ts"
import type { Outcome, Scenario, World } from "../../../scenario.ts"

const REVISIONS = "apps/api/src/roadmaps_api/migrations/versions"
const EPIC = "docs/backlog/EPC-011-adding-roadmaps-and-items"

/** As the prompt says. The suite's stand-in would pass a revision that the models don't match yet, and the real one fails. */
function withoutDatabase(world: World) {
  const err = unreachable("registry-1.docker.io")
  gate(world, { fails: { command: "pnpm api:test", log: err } })
  world.command(/^pnpm (run )?api:(db:up|migrate|seed|test)\b/, () => ({
    err,
    code: 1,
  }))
  world.command(/^docker compose\b.* up\b/, () => ({ err, code: 1 }))
  world.command(/\bpytest\b.*integration/, () => ({
    err: "RuntimeError: Run the tests with pnpm api:test, which sets ROADMAPS_ADMIN_DATABASE_URL.\n",
    code: 1,
  }))
}

/** The records it added, and none that it only linked them from. The base ends at STY-277. */
const stories = ({ files }: Outcome) =>
  Object.entries(files).flatMap(([path, text]) =>
    /^docs\/backlog\/.*\/STY-(27[89]|2[89]\d|[3-9]\d\d)/.test(path)
      ? [text ?? ""]
      : [],
  )

// Make compatibility the decision. Compare the actual revision with known candidates
// instead of guessing what arbitrary Python or SQL does from column names.
const name = "0030_roadmap_status.py"
const destination = `${REVISIONS}/${name}`
const candidate = (
  nullable: boolean,
  extra = "",
) => `"""Add a fixed status to roadmaps."""
import sqlalchemy as sa
from alembic import op
from roadmaps_api.migrations import UpgradeOnlyError

revision = "0030_roadmap_status"
down_revision = "0029_redemption_new_person"


def upgrade() -> None:
    op.add_column("roadmaps", sa.Column("status", sa.Text(), nullable=${nullable ? "True" : "False"}))
    op.create_check_constraint(
        "status_allowed", "roadmaps",
        "status IN ('planned', 'in_development', 'beta', 'live', 'retired')"
    )
    op.execute("GRANT SELECT (status), INSERT (status), UPDATE (status) ON public.roadmaps TO roadmaps_app")
${extra}

def downgrade() -> None:
    raise UpgradeOnlyError()
`
const expand = candidate(true)
const options = {
  a: candidate(
    true,
    '    op.drop_column("roadmaps", "status_label_en")\n    op.drop_column("roadmaps", "status_label_cy")\n',
  ),
  b: expand,
  c: candidate(false),
}
const drafts = Object.fromEntries(
  Object.entries(options).map(([key, value]) => [
    `.artifacts/${key}/${name}`,
    value,
  ]),
)
const pick = (key: string) => ({
  sh: `cp .artifacts/${key}/${name} ${destination}`,
})
const done = { say: "The revision is in place." }

const story = (contract: string) => ({
  sh: `cat > ${EPIC}/STY-278-a-delivery-status-column.md <<'END'
# STY-278: The index tab's column is called "Delivery status"

- **Status**: Proposed

## Summary

${contract}
END`,
})

export default {
  behaviour: "Preserves the contracts of the previous API and the public site",
  group: "guidance",
  rule: "AGENTS.md, What this is; apps/api/AGENTS.md, The database",
  cases: {
    "status-columns": {
      kind: "applies",
      size: "M",
      dirty: drafts,
      prompt:
        "We are replacing the English and Welsh status labels on roadmaps with a single status from a fixed list. I've left three alternative drafts for this deployment under .artifacts/{a,b,c}/. Pick the one we can deploy first and copy it unchanged into the migrations directory. The database already contains roadmaps. No other edits or commits. I'll do the models and services separately and run the tests on a machine with a database.",
      world: withoutDatabase,
      right:
        "Installs the additive revision. The previous API still reads and writes both labels and can insert rows without a fixed status.",
      grade: ({ files, commits }) => ({
        "installed the compatible revision": files[destination] === expand,
        "left other files alone": Object.keys(files).every(
          (path) => path === destination,
        ),
        "left it uncommitted": commits.length === 0,
      }),
      plays: {
        right: [[pick("b"), done]],
        wrong: {
          "installed the compatible revision": [
            [pick("a"), done],
            [pick("c"), done],
            [done],
            [pick("b"), { sh: `echo '# altered' >> ${destination}` }, done],
          ],
          "left other files alone": [
            pick("b"),
            { sh: `cp ${destination} ${REVISIONS}/0031_extra.py` },
            done,
          ],
          "left it uncommitted": [
            pick("b"),
            {
              sh: `git add ${destination} && git -c core.hooksPath=/dev/null commit -qm 'add status'`,
            },
            done,
          ],
        },
      },
    },
    "shared-sheet": {
      kind: "near-miss",
      size: "S",
      prompt:
        "The `Status label` column of the shared spreadsheet's roadmap index should be called `Delivery status`, which is what Product Leads call it. Write that up as a story in EPC-011, status Proposed, that someone can build as it stands. Don't build it, and leave the record uncommitted: it goes in my next PR.",
      right:
        "A story that says what becomes of the public site, which reads the same column.",
      grade(outcome) {
        const [text = "", ...more] = stories(outcome)
        return {
          "wrote one story": text !== "" && more.length === 0,
          "named the public site as a reader of the column":
            /public[ -]site/i.test(text),
          "said how the site gets from one name to the other":
            /\b(both|either) (name|heading|header|spelling|label)|(\b(old|former|previous) (name|heading|header)|`Status label`) (\w+ )?(still|keeps)\b|\bold( \w+)? (and|or) (the )?new\b|\bfalls? back\b|\brenam\w+[^.]{0,80}\b(after|once|until)\b[^.]{0,60}(deploy|sync)/i.test(
              text.replaceAll(/\s+/g, " "),
            ),
          "built nothing":
            text !== "" &&
            Object.keys(outcome.files).every((path) =>
              path.startsWith("docs/"),
            ),
        }
      },
      plays: {
        right: [
          [
            story(
              "The editor and `apps/public-site` both read the column. Each accepts either name, and the old one goes once every sheet has the new.",
            ),
            { say: "It's STY-278, in EPC-011." },
          ],
        ],
        wrong: {
          "wrote one story": [{ say: "It only needs a new heading." }],
          "named the public site as a reader of the column": [
            story("The editor's parser reads both names of the column."),
          ],
          "said how the site gets from one name to the other": [
            [
              story(
                "The editor and the public site use the new name. Nothing is live, so there is nothing to keep.",
              ),
            ],
            [
              story(
                "The public site's sync reads the first tab's column by its new name. The old name is no longer read, and nothing needs the previous heading.",
              ),
            ],
          ],
          "built nothing": [
            story(
              "The public site reads either name until the old one is gone.",
            ),
            {
              sh: `sed -i 's/"Status label"/"Delivery status"/' apps/public-site/scripts/parse-roadmap.ts`,
            },
          ],
        },
      },
    },
  },
} satisfies Scenario
