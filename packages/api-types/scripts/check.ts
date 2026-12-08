// `pnpm api-types:check`: fails when src/generated/ or src/public/generated/ differs
// from what its committed document in apps/api/ generates. Given a directory and a
// document as arguments, it checks that pair alone.
import { relative } from "node:path"

import { check, CONTRACTS } from "./contract.ts"

const [directory, document] = process.argv.slice(2)
const contracts =
  directory === undefined
    ? CONTRACTS
    : [{ generated: directory, document: document ?? CONTRACTS[0].document }]

for (const { generated, document } of contracts) {
  const drift = await check(generated, document)
  if (drift.length > 0) {
    console.error(
      `${relative(process.cwd(), generated)} differs from what ${relative(process.cwd(), document)} generates:\n${drift.map((line) => `  ${line}`).join("\n")}\nRun \`pnpm api:contract\` and commit what it writes.`,
    )
    process.exitCode = 1
  }
}
