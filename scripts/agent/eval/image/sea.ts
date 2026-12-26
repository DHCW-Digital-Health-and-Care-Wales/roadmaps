// Makes `shim.ts` a single executable, `tool`, without its types and comments.
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"

const source = stripTypeScriptTypes(readFileSync("shim.ts", "utf8"))
writeFileSync("main.mjs", source.replace(/^\s*(#!|\/\/|\/\*\*).*$/gm, ""))
const options = {
  main: "main.mjs",
  mainFormat: "module",
  output: "tool",
  disableExperimentalSEAWarning: true,
}
writeFileSync("sea.json", JSON.stringify(options))
execFileSync(process.execPath, ["--build-sea", "sea.json"])
