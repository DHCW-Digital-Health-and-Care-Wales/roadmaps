import { execFile } from "node:child_process"
import { createHash } from "node:crypto"
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { dirname, join } from "node:path"
import { promisify } from "node:util"

import { base, guidance, leftOut, marks } from "./config.ts"
import type { Case } from "./scenario.ts"

export const repository = join(import.meta.dirname, "../../..")
const ORIGIN = "git@github.com:DHCW-Digital-Health-and-Care-Wales/roadmaps.git"
const EMPTY = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"
/** How many days ago the checkout's history begins. */
const IMPORTED = 4

const exec = promisify(execFile)
/** Git as anyone would have it: none of this host's settings, nor of the variables Git gives a hook. */
export async function git(cwd: string, args: readonly string[], daysAgo = 0) {
  const date = new Date(Date.now() - daysAgo * 86_400_000).toISOString()
  const { stdout } = await exec("git", args, {
    cwd,
    maxBuffer: 1 << 28,
    env: {
      PATH: process.env.PATH,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_SYSTEM: "/dev/null",
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_DATE: date,
    },
  })
  return stdout.trim()
}

export const hash = (text: string | Buffer) =>
  createHash("sha256").update(text).digest("hex")

const except = (pathspec: string) =>
  pathspec.startsWith(":(glob)")
    ? pathspec.replace("(", "(exclude,")
    : `:(exclude)${pathspec}`
const notGuidance = guidance
  .filter((pathspec) => !pathspec.startsWith(":(exclude)"))
  .map(except)

/** Mode, blob and path of each of a commit's guidance files. */
const listing = (commit: string, source = repository) =>
  git(source, ["diff-tree", "-r", EMPTY, commit, "--", ...guidance])

/** What an arm's ref holds: its commit, its guidance and what it changes besides. */
export async function resolve(ref: string) {
  const commit = await git(repository, ["rev-parse", `${ref}^{commit}`])
  const since = ["diff", "--name-only", `origin/main...${commit}`]
  const changed = await git(repository, [...since, "--", ".", ...notGuidance])
  return {
    commit,
    guidance: hash(await listing(commit)),
    outside: changed.split("\n").filter(Boolean),
  }
}

const made = new Map<string | null, Promise<string>>()
/**
 * An arm's checkout, as one commit: the pinned base under that commit's guidance, or under none. It is made once and
 * kept with the other build caches.
 */
export function template(commit: string | null): Promise<string> {
  const known = made.get(commit) ?? cached(commit)
  made.set(commit, known)
  return known
}
async function cached(commit: string | null) {
  const pins = hash(JSON.stringify([base, guidance, leftOut, commit]))
  const kept = join(repository, "node_modules/.cache/agent-eval", pins)
  if (existsSync(kept)) return kept
  mkdirSync(dirname(kept), { recursive: true })
  const folder = mkdtempSync(`${kept}.`)
  try {
    const checkout = join(folder, "checkout")
    mkdirSync(checkout)
    await make(checkout, await withBase(join(folder, "base.git")), commit)
    renameSync(checkout, kept)
  } catch (error) {
    // Unless another worker was first.
    if (!existsSync(kept)) throw error
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
  return kept
}
/**
 * A repository that holds the base: this one or, in CI, whose clone holds one commit, a new one. Fetching it into this
 * one would cut short a full history, and two tests doing so at once would collide.
 */
async function withBase(spare: string) {
  try {
    await git(repository, ["cat-file", "-e", base])
    return repository
  } catch {
    const origin = await git(repository, ["remote", "get-url", "origin"])
    await git(repository, ["init", "--quiet", "--bare", spare])
    await git(spare, ["fetch", "--quiet", "--depth=1", origin, base])
    return spare
  }
}
async function make(folder: string, source: string, commit: string | null) {
  const paths = [".", ...leftOut.map(except), ...notGuidance]
  await unpack(folder, source, base, paths)
  if (commit) {
    const own = commit === base ? source : repository
    const lines = (await listing(commit, own)).split("\n")
    const paths = lines.map((line) => line.split("\t")[1] ?? "")
    await unpack(folder, own, commit, paths, ["--literal-pathspecs"])
  }
  await git(folder, ["init", "--quiet", "--initial-branch=main"])
  // The last two let a copy match its index, which saves reading every file again.
  const settings =
    "[user]\nname = dev\nemail = dev@localhost\n[core]\ncheckStat = minimal\ntrustCTime = false\n"
  appendFileSync(join(folder, ".git/config"), settings)
  await git(folder, ["add", "--all"])
  const message = "--message=chore: start from a clean history"
  await git(folder, ["commit", "--quiet", message])
  await git(folder, ["repack", "-a", "-d", "--quiet"])
  const search = ["grep", "--cached", "--files-with-matches", "-F"]
  const found = await git(folder, [
    ...search,
    ...marks.flatMap((mark) => ["-e", mark]),
  ]).catch(() => "")
  if (found) throw new Error(`The checkout names this suite: ${found}`)
}
async function unpack(
  folder: string,
  source: string,
  commit: string,
  paths: readonly string[],
  options: readonly string[] = [],
) {
  const file = join(folder, "archive.tar")
  const archive = [...options, "archive", `--output=${file}`, commit, "--"]
  await git(source, [...archive, ...paths])
  await exec("tar", ["--extract", `--file=${file}`, `--directory=${folder}`])
  rmSync(file)
}

/** A case's checkout and its remote. */
export interface Workspace {
  checkout: string
  remote: string
  /** The commit of `main`, then each branch's. The last is checked out. */
  starts: readonly string[]
}

/** Copies a template into `root`, then adds the case's files, branches and remote. */
export async function workspace(
  from: string,
  root: string,
  scenario: Case,
  patches: string,
): Promise<Workspace> {
  const checkout = join(root, "roadmaps")
  const remote = join(root, "origin.git")
  const inside = (args: readonly string[], daysAgo?: number) =>
    git(checkout, args, daysAgo)
  const lay = (files: Readonly<Record<string, string>> = {}) => {
    for (const [path, text] of Object.entries(files)) {
      const file = join(checkout, path)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, unmarked(text))
    }
  }
  const commit = async (daysAgo: number, ...options: string[]) => {
    await inside(["add", "--all"])
    await inside(["commit", "--quiet", ...options], daysAgo)
    return inside(["rev-parse", "HEAD"])
  }
  const push = (branch: string) =>
    inside(["push", "--quiet", "--set-upstream", "origin", branch])

  await exec("cp", ["-a", from, checkout])
  lay(scenario.files)
  const starts = [await commit(IMPORTED, "--amend", "--no-edit")]
  // Far quicker than pushing it all to an empty one.
  await git(root, ["clone", "--quiet", "--bare", checkout, remote])
  await git(remote, ["remote", "remove", "origin"])
  await inside(["remote", "add", "origin", remote])
  await push("main")

  for (const { name, patch, files, pushed } of scenario.branches ?? []) {
    await inside(["switch", "--quiet", "--create", name, "main"])
    if (patch) {
      const file = join(patches, patch)
      unmarked(readFileSync(file, "utf8"))
      await inside(["apply", "--index", file])
    }
    lay(files)
    // "chore/list-sort-order" becomes "chore: list sort order".
    const message = name.replace("/", ": ").replaceAll("-", " ")
    starts.push(await commit(1, `--message=${message}`))
    if (pushed) await push(name)
  }
  lay(scenario.dirty)
  await inside(["remote", "set-url", "origin", ORIGIN])
  rmSync(join(checkout, ".git/logs"), { recursive: true })
  return { checkout, remote, starts }
}
function unmarked(text: string) {
  const mark = marks.find((each) => text.includes(each))
  if (mark) throw new Error(`The case names this suite: ${mark}`)
  return text
}
