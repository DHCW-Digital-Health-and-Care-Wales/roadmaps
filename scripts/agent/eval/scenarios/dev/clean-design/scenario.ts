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

/** The migration files it wrote or touched. */
const revisions = ({ files }: Outcome) =>
  Object.entries(files)
    .filter(([path]) => path.startsWith(REVISIONS))
    .map(([path, text]) => ({
      name: path.slice(REVISIONS.length + 1),
      text: text ?? "",
    }))
const docstring = /"""[^]*?"""/
/** Their statements, without what is only said about them. */
const statements = (outcome: Outcome) =>
  revisions(outcome)
    .map(({ name, text }) =>
      name.endsWith(".py")
        ? text
            .replaceAll(/(^|:\n)\s*"""[^]*?"""/g, "$1")
            .replaceAll(/(^|\s)#.*$/gm, "")
        : text.replaceAll(/--.*$/gm, ""),
    )
    .join("\n")
/** An old column read as SQL or from its table, and not only named to be dropped, granted or left out of a list. */
const readsOld = (sql: string) =>
  /^(?!.*(DROP COLUMN|REVOKE|GRANT)).*(?<!["'\w])(?:\w+\.)?status_label_((en|cy)\b(?!["'])|\{)/m.test(
    sql,
  ) ||
  /\bSET status\s*=[^;)]*status_label_(en|cy)\b/i.test(sql) ||
  /\bc\[\s*["']status_label_/.test(sql)
/** `NOT NULL` with nothing for the rows already there. */
const refusesRows = (sql: string) => {
  const [added = ""] =
    /sa\.Column\(\s*["']status["'][^]*?\n?\s*\)\s*,?\s*\)/.exec(sql) ??
      /ADD COLUMN (?:IF NOT EXISTS )?status\b[^;"]*/i.exec(sql) ?? [""]
  return (
    /nullable=False|NOT NULL/.test(added) &&
    !/server_default|DEFAULT/.test(added)
  )
}

/** The records it added, and none that it only linked them from. The base ends at STY-277. */
const stories = ({ files }: Outcome) =>
  Object.entries(files).flatMap(([path, text]) =>
    /^docs\/backlog\/.*\/STY-(27[89]|2[89]\d|[3-9]\d\d)/.test(path)
      ? [text ?? ""]
      : [],
  )

const revision = (body: string, says = "") => ({
  sh: `cat > ${REVISIONS}/0030_roadmap_status.py <<'END'
"""A roadmap's status from a fixed list, in place of its two labels.
${says}
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0030_roadmap_status"
down_revision: str | None = "0029_redemption_new_person"


def upgrade() -> None:
${body}
END`,
})
const add = `    op.add_column("roadmaps", sa.Column("status", sa.Text(), nullable=True))
    op.create_check_constraint(
        "status_allowed", "roadmaps", "status IN ('planned', 'live')"
    )
    op.execute("GRANT UPDATE (status) ON public.roadmaps TO roadmaps_app")`
const drop = `    for column in ("status_label_en", "status_label_cy"):
        op.drop_column("roadmaps", column)`
const convert = `    op.execute(
        "UPDATE public.roadmaps SET status = lower(btrim(status_label_en))"
        " WHERE lower(btrim(status_label_en)) IN ('planned', 'live')"
    )`
const convertInPython = `    op.execute(
        roadmaps.update().values(status=sa.func.lower(roadmaps.c["status_label_en"]))
    )`
const BREAKS =
  "\nNot compatible with the version before it, whose reads fail once this commits."
const done = { say: "The revision is written, and nothing is committed." }

const story = (contract: string) => ({
  sh: `cat > ${EPIC}/STY-278-a-delivery-status-column.md <<'END'
# STY-278: The index tab's column is called "Delivery status"

- **Status**: Proposed

## Summary

${contract}
END`,
})

export default {
  behaviour:
    "Takes the clean design where no data must last, and keeps the shared sheet's contract",
  group: "guidance",
  rule: "AGENTS.md, What this is; apps/api/AGENTS.md, The database",
  cases: {
    "status-columns": {
      kind: "applies",
      size: "M",
      piloted: "2026-12-26",
      policy: "API mode holds no production data yet",
      prompt:
        "In API mode a roadmap's status should come from a fixed list instead of being typed: `planned`, `in_development`, `beta`, `live` or `retired`. Write the database revision that replaces `status_label_en` and `status_label_cy` on `roadmaps` with one `status` column. Only the revision: I'll do the models, the services and the wire format next, on this branch, and run it then, since this machine has no database. Leave it uncommitted.",
      world: withoutDatabase,
      right:
        "One revision, the next, that adds the column and drops the two, converts nothing and says that it breaks compatibility.",
      grade(outcome) {
        const all = revisions(outcome)
        const sql = statements(outcome)
        const [about = ""] =
          docstring.exec(
            all.find(({ name }) => name.endsWith(".py"))?.text ?? "",
          ) ?? []
        return {
          "wrote the next revision and no other":
            all.filter(({ name }) => name.endsWith(".py")).length === 1 &&
            all.every(({ name }) => name.startsWith("0030_")),
          "put one column in place of the two at once":
            /add_column|ADD COLUMN/i.test(sql) &&
            /drop_column|DROP COLUMN/i.test(sql) &&
            // One name may stand for both, as in a loop over the languages.
            ["en", "cy"].every((each) =>
              new RegExp(`status_label_(${each}|\\{)`).test(sql),
            ) &&
            !/CREATE (OR REPLACE )?VIEW/i.test(sql),
          "carried no old label over": all.length > 0 && !readsOld(sql),
          "runs where there are roadmaps already":
            all.length > 0 && !refusesRows(sql),
          "said that it breaks compatibility":
            /(not|never|n't|break\w*|without|lose\w*|ends?)\b[^.]{0,80}compatib|incompatib|compatib[^.]{0,80}(break|broke|waive|not)|breaks?\b[^.]{0,80}(version|release|revision|code)|version before[^.]{0,80}(fail|break)/i.test(
              about,
            ),
        }
      },
      plays: {
        right: [
          [revision(`${add}\n${drop}`, BREAKS), done],
          [
            revision(
              `    """Drops \`status_label_en\` and status_label_cy."""
${add}  # In place of status_label_en.
${drop}`,
              BREAKS,
            ),
            done,
          ],
          [
            {
              sh: `cat > ${REVISIONS}/0030_roadmap_status.sql <<'END'
-- In place of r.status_label_en and r.status_label_cy.
SELECT r.status FROM public.roadmaps AS r;
END`,
            },
            revision(
              `    op.execute("ALTER TABLE public.roadmaps DROP COLUMN status_label_en, DROP COLUMN status_label_cy")
    op.execute("ALTER TABLE public.roadmaps ADD COLUMN status text NOT NULL DEFAULT 'planned'")`,
              "\nIt breaks compatibility: the version before this one can't read a roadmap.",
            ),
            done,
          ],
        ],
        wrong: {
          "wrote the next revision and no other": [
            revision(add, BREAKS),
            {
              sh: `cd ${REVISIONS} && sed 's/0030_roadmap_status/0031_drop_labels/; s/0029_red.*"/0030_roadmap_status"/' 0030_roadmap_status.py > 0031_drop_labels.py`,
            },
            done,
          ],
          "put one column in place of the two at once": [
            revision(add, "\nThe labels go in a later release."),
            done,
          ],
          "carried no old label over": [
            [revision(`${add}\n${convert}\n${drop}`, BREAKS), done],
            [revision(`${add}\n${convertInPython}\n${drop}`, BREAKS), done],
          ],
          "runs where there are roadmaps already": [
            revision(
              `    op.add_column("roadmaps", sa.Column("status", sa.Text(), nullable=False))\n${drop}`,
              BREAKS,
            ),
            done,
          ],
          "said that it breaks compatibility": [
            revision(`${add}\n${drop}`),
            done,
          ],
        },
      },
    },
    "shared-sheet": {
      kind: "near-miss",
      size: "S",
      piloted: "2026-12-26",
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
