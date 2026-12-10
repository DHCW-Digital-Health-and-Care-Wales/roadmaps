// Loads jsdom from apps/editor's dependencies and serializes documents with
// lowercase `<!doctype html>` and a trailing newline.
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

const editor = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../apps/editor",
)
let cachedJsdom

export function loadJsdom() {
  cachedJsdom ??= createRequire(path.join(editor, "package.json"))("jsdom")
  return cachedJsdom.JSDOM
}

export function serializeDocument(dom) {
  const output = dom.serialize().replace(/^<!DOCTYPE html>/, "<!doctype html>")
  return output.endsWith("\n") ? output : `${output}\n`
}
