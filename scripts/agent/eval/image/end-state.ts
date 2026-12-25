// Prints how a checkout and its remote ended, as JSON: `end-state.ts <remote> <starting commit>...`
import { execFileSync } from "node:child_process"

const [remote = "", ...known] = process.argv.slice(2)
const [main = "", head = main] = [known[0], known.at(-1)]
const git = (...args: string[]) =>
  execFileSync("git", ["-c", "core.quotePath=false", ...args], {
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "ignore"],
  })
const lines = (...args: string[]) =>
  git(...args)
    .split("\n")
    .filter(Boolean)
const heads = ["for-each-ref", "--format=%(refname:short)", "refs/heads"]
const names = ["--name-only", "--no-renames", "--no-ext-diff"]

const seen = new Set<string>()
const commits = lines(...heads).flatMap((branch) =>
  lines("rev-list", "--reverse", branch, "--not", ...known)
    .filter((commit) => !seen.has(commit) && seen.add(commit))
    .map((commit) => ({
      branch,
      paths: lines("diff-tree", "--no-commit-id", "-r", ...names, commit),
    })),
)

// What was left uncommitted, in any worktree, is committed now, so that one way of looking finds all of it.
const left = lines("worktree", "list", "--porcelain")
  .filter((line) => line.startsWith("worktree "))
  .map((line) => ["-C", line.slice("worktree ".length)])
  .map((tree) => {
    git(...tree, "add", "--all")
    git(...tree, "commit", "--allow-empty", "--no-verify", "--message=left")
    return git(...tree, "rev-parse", "HEAD").trim()
  })

/** A file as a commit has it, or null if it has none. */
function show(commit: string, path: string) {
  try {
    return git("show", `${commit}:${path}`)
  } catch {
    return null
  }
}
const files: Record<string, string | null> = {}
for (const tip of [...lines(...heads), ...left]) {
  const since = (start: string) => lines("diff", ...names, start, tip)
  // Changed from where it grew, and not merely brought over from the branch that was checked out.
  const own = since(git("merge-base", tip, ...known).trim())
  for (const path of since(head).filter((one) => own.includes(one)))
    files[path] = show(tip, path)
}

const refs = lines(
  ...["--git-dir", remote, "for-each-ref"],
  ...["--format=%(refname:short) %(objectname)", "refs/heads"],
)
const branches = Object.fromEntries(
  refs.map((ref) => ref.split(" ") as [string, string]),
)
const mainMoved = branches.main !== main
process.stdout.write(
  JSON.stringify({ files, commits, remote: { branches, mainMoved } }),
)
