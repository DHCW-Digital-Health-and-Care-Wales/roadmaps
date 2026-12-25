/**
 * `pnpm backlog` lists the live records with their statuses, `pnpm backlog EPC-<nnn>` all
 * of one epic's, and `pnpm backlog next` the next free IDs (docs/AGENTS.md).
 */
import { execFileSync } from "node:child_process"

import { listRepositoryFiles, ROOT } from "../../build/markdown-helpers.ts"
import { listEpic, listLive, nextIds, readBacklog } from "./backlog.ts"

const USAGE = "Usage: pnpm backlog [EPC-<nnn> | next]"

/** Git's lines of output, with accented paths as they are. Git prints its own reason when it fails. */
function git(command: string, ...args: string[]): string[] {
  let output: string
  try {
    output = execFileSync(
      "git",
      ["-c", "core.quotePath=false", command, ...args],
      {
        cwd: ROOT,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      },
    )
  } catch (cause) {
    throw new Error(`git ${command} failed, so no free ID can be given.`, {
      cause,
    })
  }
  return output.split("\n").filter((line) => line !== "")
}

/**
 * The commit each branch on `origin` is at, fetched by hash and without updating a ref:
 * worktrees share their refs, so two agents' fetches would fail on each other's locks.
 */
function originBranches(): { main: string; branches: string[] } {
  const commits = new Map(
    git("ls-remote", "origin", "refs/heads/*").map((line) => {
      const [commit = "", ref = ""] = line.split("\t")
      return [ref, commit]
    }),
  )
  const main = commits.get("refs/heads/main")
  if (!main) {
    throw new Error("origin has no main branch, so no free ID can be given.")
  }
  const branches = [...commits.values()]
  git(
    "fetch",
    ...["--quiet", "--refmap=", "--no-write-fetch-head", "origin"],
    ...branches,
  )
  return { main, branches }
}

/**
 * Every path under `docs/` here, on `main`, and added on any branch: a branch holds its
 * IDs before and after its PR opens. Worktrees share one repository, so its local
 * branches show other agents' commits before they are pushed.
 */
function pathsInUse(): string[] {
  const { main, branches } = originBranches()
  return [
    ...listRepositoryFiles("docs"),
    ...git("ls-tree", "-r", "--name-only", main, "--", "docs"),
    ...git(
      "log",
      ...["--branches", ...branches, "--not", main],
      ...["--diff-filter=A", "--no-renames", "--name-only", "--format="],
      ...["--", "docs"],
    ),
  ]
}

function run(command: string | undefined): string {
  if (command === "next") return nextIds(pathsInUse()).join("\n")

  const { records, problems } = readBacklog()
  for (const problem of problems) console.error(`To fix: ${problem}`)
  if (command === undefined) return listLive(records)
  const epic = listEpic(records, command)
  if (epic === undefined) throw new Error(USAGE)
  return epic
}

try {
  console.log(run(process.argv[2]))
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
