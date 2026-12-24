import { expect, it } from "vitest"

import sheetLists from "../../../../public-site/scripts/sheet-lists.ts?raw"
import builtInOrganisations from "./built-in-organisations.ts?raw"

/** The `organisation(…)` entries of the list `source` exports under `name`, as written. */
function entriesOf(source: string, name: string): string {
  const [, list = ""] = source.split(`export const ${name}`)
  const [entries = ""] = list.slice(list.indexOf("= [")).split("\n]\n")
  return entries
}

it("holds the public site's organisations, entry for entry, in its order (STY-272)", () => {
  const entries = entriesOf(builtInOrganisations, "BUILT_IN_ORGANISATIONS")

  expect(entries.match(/organisation\(/g)).toHaveLength(14)
  expect(entries).toBe(entriesOf(sheetLists, "SHEET_ORGANISATIONS"))
})
