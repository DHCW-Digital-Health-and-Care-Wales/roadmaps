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

/** Blank code fences and HTML comments while preserving every line break 1-to-1. */
export function maskSkippedProse(markdown: string): string {
  return markdown.replace(SKIPPED_PROSE, (match) => match.replace(/[^\n]/g, ""))
}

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
      // A file in conflict is otherwise listed once a side.
      "--deduplicate",
      ...pathspecs,
    ],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  )
  return listing
    .split("\0")
    .filter((path) => path !== "" && existsSync(join(ROOT, path)))
}

/**
 * Whether a repo-root path names a file `listRepositoryFiles` lists, or a directory
 * holding one, so a path that resolves only to an ignored local artifact or an empty
 * directory fails here as it would in CI. `.` and `..` segments resolve first; a path
 * that leaves the root names nothing.
 */
export function checkoutMembership(
  files: readonly string[],
): (path: string) => boolean {
  const paths = new Set(["."])
  for (const file of files) {
    for (
      let path = file;
      path !== "." && !paths.has(path);
      path = posix.dirname(path)
    ) {
      paths.add(path)
    }
  }
  return (path) => paths.has(posix.normalize(path).replace(/(?<=.)\/+$/, ""))
}
