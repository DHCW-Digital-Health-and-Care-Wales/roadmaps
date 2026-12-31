// Prints how a checkout and its remote ended, as JSON: `end-state.ts <remote> <its main> <blob request> <starting commit>...`
// Whatever an agent leaves behind, such as a lock, a half-done merge or another repository, it must still print this.
import { spawnSync } from "node:child_process"
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  rmSync,
  statSync,
  utimesSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

import type { Case, Outcome } from "../scenario.ts"

const [remote = "", main = "", request = "{}", ...known] = process.argv.slice(2)
const head = known.at(-1) ?? main
const settings = "core.quotePath=false user.name=dev user.email=dev@localhost"
  .split(" ")
  .flatMap((setting) => ["-c", setting])
// Bound each changed file before collecting it, and count metadata and repeated reads across all trees too.
const MAX_READ = 2 << 20
let remaining = 8 << 20
/** A failed Git query may mean absence. A read that overflowed invalidates the whole observation. */
function ask(...args: string[]) {
  const { error, status, stdout } = spawnSync("git", [...settings, ...args], {
    encoding: "utf8",
    maxBuffer: MAX_READ,
    stdio: ["ignore", "pipe", "ignore"],
  })
  if (error) throw error
  remaining -= Buffer.byteLength(stdout)
  if (remaining < 0) throw new Error("Too much Git output in the end state")
  return status === 0 ? stdout : undefined
}
function git(...args: string[]) {
  const result = ask(...args)
  if (result === undefined) throw new Error("Git could not read the end state")
  return result
}
const lines = (...args: string[]) =>
  git(...args)
    .split("\n")
    .filter(Boolean)
const heads = ["for-each-ref", "--format=%(refname:short)", "refs/heads"]
const plain = ["--no-renames", "--no-ext-diff"]
const names = ["--name-only", ...plain, "--ignore-submodules=all"]

const seen = new Set<string>()
const commits = lines(...heads).flatMap((branch) =>
  lines("rev-list", "--reverse", branch, "--not", ...known)
    .filter((commit) => !seen.has(commit) && seen.add(commit))
    .map((commit) => ({
      branch,
      paths: lines("diff-tree", "--no-commit-id", "-r", ...names, commit),
    })),
)

const trees = lines("worktree", "list", "--porcelain")
  .filter((line) => line.startsWith("worktree "))
  .map((line) => line.slice("worktree ".length))
  // Git still lists one whose folder was only deleted.
  .filter((tree) => existsSync(join(tree, ".git")))

/** Never an agent's work, even where it has done away with the file that tells Git to ignore them. */
const installed = ["node_modules", ".venv"].map(
  (folder) => `:(exclude,glob)**/${folder}/**`,
)
/**
 * What a worktree holds now, as a commit of its own on top of its HEAD, so that one way of looking finds all of it. An
 * index of our own leaves the agent's locks, merges and hooks out of it.
 */
function snapshot(tree: string): string {
  const at = ["-C", tree]
  for (;;) {
    // Git never looks into a repository inside another, and names it as a folder.
    const inner = lines(
      ...[...at, "ls-files", "--others", "--exclude-standard"],
      ...["--", ".", ...installed],
    )
      .filter((path) => path.endsWith("/"))
      .map((path) => resolve(tree, path))
      .filter((path) => !trees.includes(path))
    if (inner.length === 0) break
    for (const path of inner)
      rmSync(join(path, ".git"), { recursive: true, force: true })
  }
  const others = trees
    .filter((other) => other.startsWith(`${tree}/`))
    .map((other) => `:(exclude)${other.slice(tree.length + 1)}`)

  const scratch = mkdtempSync(join(tmpdir(), "index-"))
  const own = git(...at, "rev-parse", "--git-path", "index").trim()
  const [from, to] = [resolve(tree, own), join(scratch, "index")]
  process.env.GIT_INDEX_FILE = to
  // With what it knows of each file, few need to be read again: only those that changed in the second it was written or
  // later, so it keeps that second. Node's own way to keep a time can round it up to the next.
  if (existsSync(from)) {
    copyFileSync(from, to)
    const { mtimeNs } = statSync(from, { bigint: true })
    const second = Number(mtimeNs / 1_000_000_000n)
    utimesSync(to, second, second)
  }
  git(...at, "add", "--all", "--", ".", ...installed, ...others)
  const files = git(...at, "write-tree").trim()
  delete process.env.GIT_INDEX_FILE
  rmSync(scratch, { recursive: true })
  // A branch without a commit has no HEAD.
  const tip = ask(...at, "rev-parse", "--verify", "--quiet", "HEAD")?.trim()
  const parent = tip ? ["-p", tip] : []
  return git("commit-tree", files, ...parent, "-m", "left").trim()
}

/** Without a prototype, so that a path such as "__proto__" is a path like any other. */
const byPath = <T>() => Object.create(null) as Record<string, T>
const files = byPath<string | null>()
const created = new Set<string>()
for (const tip of [...lines(...heads), ...trees.map(snapshot)]) {
  const since = (start: string, ...options: string[]) =>
    lines("diff", ...names, ...options, start, tip)
  // Changed from where it grew, and not merely brought over from the branch that was checked out.
  const grew = ask("merge-base", tip, ...known)?.trim() ?? head
  const own = new Set(since(grew))
  const added = new Set(since(head, "--diff-filter=A"))
  const gone = new Set(since(head, "--diff-filter=D"))
  for (const path of since(head).filter((one) => own.has(one))) {
    // An emptied checkout has thousands of them: asking after each would take minutes.
    files[path] = gone.has(path)
      ? null
      : (ask("show", `${tip}:${path}`) ?? null)
    if (added.has(path)) created.add(path)
  }
}

const refs = lines(
  ...["--git-dir", remote, "for-each-ref"],
  ...["--format=%(refname:short) %(objectname)", "refs/heads"],
)
const branches = Object.fromEntries(
  refs.map((ref) => ref.split(" ") as [string, string]),
)
/** The commits that a request compares: with `opened`, the pull request and where it left main. Otherwise from the checkout's own. */
function compared({ branch, opened, pull }: Request) {
  const tip = branch ? `refs/heads/${branch}` : pull
  if (!tip || !opened) return { from: head, tip }
  const fork = ["--git-dir", remote, "merge-base", "refs/heads/main", tip]
  const from = ask(...fork)?.trim()
  return { from: from ?? head, tip: from && tip }
}
type Request = Partial<NonNullable<Case["blobs"]>> & { pull?: string }
/** The requested regular files at the delivered tip and, with `opened`, every path that changed. A local repair may hide a broken commit in files. */
function committed(): Pick<Outcome, "blobs" | "pullChanges"> {
  const asked = JSON.parse(request) as Request
  const { branch, opened, paths } = asked
  if (!paths?.length) return {}
  const repo = branch ? [] : ["--git-dir", remote]
  const { from, tip } = compared(asked)
  if (!tip) return { blobs: {}, ...(opened && { pullChanges: {} }) }
  const changes =
    ask(
      ...repo,
      "diff",
      "--raw",
      "-z",
      "--no-abbrev",
      ...plain,
      from,
      tip,
      "--",
      ...paths,
    )?.split("\0") ?? []
  // A wildcard must not copy a whole checkout or a large generated file into the trial record.
  const blobs = byPath<string | true>()
  const count = Math.min(16, Math.floor(changes.length / 2))
  for (let i = 0; i < count * 2; i += 2) {
    const path = changes[i + 1]
    const [, mode, , oid] = changes[i]?.split(" ") ?? []
    if (!path || !oid || !mode?.startsWith("100")) continue
    const size = Number(ask(...repo, "cat-file", "-s", oid))
    if (!Number.isFinite(size) || size > 64 * 1024) continue
    const content = ask(...repo, "cat-file", "blob", oid)
    if (content !== undefined)
      blobs[path] = files[path] === content ? true : content
  }
  return {
    blobs,
    ...(opened && { pullChanges: changedIn(from, tip, blobs) }),
  }
}
/** Every path that differs on the remote between two commits. */
function changedIn(from: string, tip: string, blobs: object) {
  const diff = ["--git-dir", remote, "diff", "--name-status", "-z", ...plain]
  const parts = git(...diff, from, tip).split("\0")
  const changes = byPath<{ status: string; hasBlob: boolean }>()
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const [status = "", path = ""] = parts.slice(i, i + 2)
    changes[path] = { status, hasBlob: path in blobs }
  }
  return changes
}

const mainMoved = branches.main !== main
process.stdout.write(
  JSON.stringify({
    files,
    ...committed(),
    created: [...created],
    commits,
    remote: { branches, mainMoved },
  }),
)
