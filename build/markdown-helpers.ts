import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { join, posix } from "node:path"

/** Repository root, shared by the root package's Markdown and guide tests. */
export const ROOT = join(import.meta.dirname, "..")

/** Fenced code block (backticks or tildes), closed by an equal-or-longer fence or EOF. */
export const CODE_FENCE_SOURCE =
  /^[ \t]*(?<fence>(?<mark>`|~)\k<mark>{2,})[^\n]*\n[\s\S]*?(?:^[ \t]*\k<fence>\k<mark>*[ \t]*$|(?![\s\S]))/
    .source

/** HTML comment span. */
export const HTML_COMMENT_SOURCE = /<!--[\s\S]*?-->/.source

/** Non-prose Markdown regions (code fences and HTML comments) stripped before scanning prose. */
export const SKIPPED_PROSE = new RegExp(
  `${CODE_FENCE_SOURCE}|${HTML_COMMENT_SOURCE}`,
  "gm",
)

/** Tracked and untracked non-ignored files on disk, optionally filtered by Git pathspecs. */
export function listRepositoryFiles(...pathspecs: string[]): string[] {
  const listing = execFileSync(
    "git",
    [
      "ls-files",
      "-z",
      "--cached",
      "--others",
      "--exclude-standard",
      ...pathspecs,
    ],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  )
  return listing
    .split("\0")
    .filter((path) => path !== "" && existsSync(join(ROOT, path)))
}

/**
 * Whether a repository-relative path names one of `files` or a directory above one: what
 * a fresh checkout holds, since Git keeps no empty directory, so a check run locally
 * agrees with CI's.
 * Incident: in December 2026 archiving a directory's only file left it empty on disk; a
 * guide citing it passed `existsSync` locally and failed in CI. Review by March 2027.
 */
export function inCheckout(
  files: readonly string[],
): (path: string) => boolean {
  const paths = new Set(["."])
  for (const file of files) {
    for (let path = file; !paths.has(path); path = posix.dirname(path)) {
      paths.add(path)
    }
  }
  return (path) => paths.has(posix.normalize(path).replace(/(?<=.)\/+$/, ""))
}
