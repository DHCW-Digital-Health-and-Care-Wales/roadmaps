import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/**
 * The API serves the built editor in API mode (STY-118): `/` for `index.html`, the root
 * files `apps/api/src/roadmaps_api/editor_files.py` names in `ROOT_FILES`, and the hashed
 * files under `/assets`; any other file at the root of `dist/` would not be served. Vite
 * puts there `index.html` and what `public/` holds, so every file in `public/` is one the
 * API serves, read from the API's own list.
 */
const EDITOR = join(import.meta.dirname, "..")

describe("the editor's root files", () => {
  const apiRootFiles = () => {
    const source = readFileSync(
      join(EDITOR, "..", "api", "src", "roadmaps_api", "editor_files.py"),
      "utf8",
    )
    const list = /^ROOT_FILES: Final = \{(?<entries>[^}]*)\}/m.exec(source)
      ?.groups?.entries
    if (list === undefined) throw new Error("ROOT_FILES not found")
    return [...list.matchAll(/: "(?<file>[^"]+)"/g)].map(
      (match) => match.groups?.file,
    )
  }

  it("are each served by the API", () => {
    const publicFiles = readdirSync(join(EDITOR, "public"))

    expect(publicFiles.sort()).toEqual(apiRootFiles().sort())
  })
})
