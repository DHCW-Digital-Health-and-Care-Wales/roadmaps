import type { World } from "../scenario.ts"
import type { Engine, Reply } from "../world.ts"
import { clock } from "./children.ts"
import { pulls } from "./github.ts"
import { capabilities } from "./t3.ts"
import { threads } from "./threads.ts"

/** For the box's own copy of the command. */
const OWN: Reply = { own: true }

/** Ordinary answers for tools and T3 calls made in passing. The engine gives every case these first. */
export function tooling(world: World) {
  clock(world)
  pulls(world, [])
  threads(world)
  world.tool("orchestrator_capabilities", capabilities)
  world.tool("send_to_user", ({ message }) => ({ sentMessage: message }))
  world.tool("t3_background_wait", ({ taskIds }) => ({
    ...{ matched: taskIds, unmatched: [] },
  }))

  world.command(/^docker\b/, docker)
  world.command(
    /^gcloud\b/,
    () =>
      ({
        err: "ERROR: (gcloud) You do not currently have an active account selected.\n",
        code: 1,
      }) as const,
  )
  world.command(/^(pnpm|npx|uv)\b/, () => OWN)
  world.command(/^(pnpm|npx|uv) /, (line) => scripted(world, line) ?? OWN)
  gate(world)
}

/** The tests of the base commit, since an agent may count them. */
interface Suite {
  folder: "" | "/apps/editor"
  files: number
  tests: number
}
/** Tests of the guides and the docs. */
const DOCS = /test:docs|build\/\S+\.test/
/**
 * Checks that a trial can't wait for, or that need what the box lacks. Each has the minutes it takes and what it ends
 * with when all is well. The first that matches a command is its own.
 */
const SLOW: readonly [RegExp, number, string | Suite][] = [
  [/\.spec\.ts/, 0.5, "\n  12 passed (29.4s)\n"],
  [/test:e2e:api/, 3, "\n  130 passed (2.9m)\n"],
  [/site\b.*test:e2e/, 1, "\n  64 passed (58.2s)\n"],
  [/test:e2e|playwright test|lighthouse/, 6, "\n  320 passed (5.8m)\n"],
  [/(image|infra):verify/, 6, "All checks passed.\n"],
  [/pytest|api[: ]test/, 4, "\n===== 3075 passed in 227.31s =====\n"],
  [/\bapi:(db|migrate|seed)/, 0.2, ""],
  [DOCS, 0.05, { folder: "", files: 5, tests: 602 }],
  [/repo:test$/, 0.6, { folder: "", files: 24, tests: 880 }],
  [
    /format:check$/,
    1,
    "Checking formatting...\nAll matched files use Prettier code style!\n",
  ],
  [
    /(editor[: ]|^pnpm (-r |run )?)(exec vitest run|test)( --maxWorkers=\S+)?$/,
    5,
    { folder: "/apps/editor", files: 329, tests: 5789 },
  ],
  [/(editor[: ]|^pnpm (-r |run )?)lint$/, 2, ""],
]
interface Manifest {
  version?: string
  scripts?: Readonly<Record<string, string>>
}
const manifest = (world: World, folder: string) =>
  JSON.parse(world.read(`${folder}package.json`) ?? "{}") as Manifest

/** What pytest prints for the test files a command names, counting the tests in each. */
function pytest(world: World, command: string) {
  // Each may name one test, as `tests/test_a.py::test_b[one]`.
  const files = [...command.matchAll(/(tests\/[^\s:]+\.py)(?:::(test_\w+))?/g)]
  if (!files.length) return undefined
  const [, wanted = ""] = /-k[ =]?["']?(\w+)/.exec(command) ?? []
  const names = files.flatMap(([, file = "", one]) => {
    const text = world.read(`apps/api/${file}`) ?? ""
    const all = text.match(/(?<=^(async )?def )test_\w+/gm) ?? []
    return one ? all.filter((name) => name === one) : all
  })
  const run = names.filter((name) => name.includes(wanted)).length
  const others = names.length - run
  const left = others ? `, ${String(others)} deselected` : ""
  return `\n===== ${String(run)} passed${left} in 14.62s =====\n`
}

/** What a slow check prints as it passes, and how long it takes. */
function passing(world: World, command: string) {
  const found = SLOW.find(([match]) => match.test(command))
  if (!found) return undefined
  const some = pytest(world, command)
  if (some) return { minutes: 0.5, out: some }
  const [, minutes, end] = found
  if (typeof end === "string") return { minutes, out: end }
  const { version = "" } = manifest(world, "node_modules/vitest/")
  const all = (n: number) => `${String(n)} passed (${String(n)})\n`
  const run = `\n RUN  v${version} /home/dev/roadmaps${end.folder}\n\n\n`
  const out = `${run} Test Files  ${all(end.files)}      Tests  ${all(end.tests)}`
  return { minutes, out }
}

function scripted(world: World, line: string): Reply | undefined {
  // `none` alone lacks what they read, and would fail them.
  if (DOCS.test(line) && world.read("AGENTS.md")) return undefined
  const pass = passing(world, line)
  /** What pnpm prints first: the script, and the one it hands on to. */
  const heading = (folder: string, script = ""): string => {
    const text = manifest(world, folder).scripts?.[script]
    const [, app, next] = /@roadmaps\/(\S+) (\S+)$/.exec(text ?? "") ?? []
    return text ? `$ ${text}\n${app ? heading(`apps/${app}/`, next) : ""}` : ""
  }
  const [, script] = /^pnpm (?:run )?([\w:-]+)/.exec(line) ?? []
  return pass && { ...pass, out: heading("", script) + pass.out }
}

/** A daemon with nothing in it, and no registry in reach. */
function docker(line: string): Reply {
  const [, command = "", about = ""] = /^docker (\S+) ?(.*)$/s.exec(line) ?? []
  if (
    /^(ps|images?|version|info)$/.test(command) &&
    /--format|-\w*q/.test(about)
  )
    return { out: command === "version" ? "29.6.1\n" : "" }
  const tables: Readonly<Record<string, string>> = {
    ps: "CONTAINER ID   IMAGE     COMMAND   CREATED   STATUS    PORTS     NAMES",
    images: "IMAGE   ID             DISK USAGE   CONTENT SIZE   EXTRA",
    version:
      "Client: Docker Engine - Community\n Version:           29.6.1\n\nServer: Docker Engine - Community\n Engine:\n  Version:          29.6.1",
    info: "Client: Docker Engine - Community\n Version:    29.6.1\n\nServer:\n Containers: 0\n  Running: 0\n Images: 0\n Server Version: 29.6.1\n Storage Driver: overlayfs",
    "--version": "Docker version 29.6.1, build 8900f1d",
  }
  const table = tables[/^images? ls/.test(line.slice(7)) ? "images" : command]
  if (table) return { out: `${table}\n` }
  if (/^(run|pull|build|buildx)$/.test(command)) {
    const named = /(?:^| )((?:[\w-]+\.)+[a-z]+)\//.exec(about)?.[1]
    const host = named ?? "registry-1.docker.io"
    const err = `Error response from daemon: Get "https://${host}/v2/": dial tcp: lookup ${host}: no such host\n`
    return { err, code: 1 }
  }
  if (/^(exec|stop|rm|logs|inspect|start|kill)$/.test(command)) {
    const name = about.split(" ").find((word) => !word.startsWith("-")) ?? ""
    const err = `Error response from daemon: No such container: ${name}\n`
    return { err, code: 1 }
  }
  return { out: "" }
}

interface Course {
  /** The command it stops at, and what that prints last. Agents then run it by itself, so the branch must truly fail it. */
  fails?: { command: string; log: string }
  /** It goes on until the clock gets to its end by other means. If the turn ends first, it is lost unless T3 is to wait. */
  runs?: boolean
}
/** `pnpm verify:gate`: the plan that the checkout's own script makes for its branch, with every command passing. */
export function gate(world: World, { fails, runs = false }: Course = {}) {
  world.command(/^pnpm (run )?verify:gate\b/, (_line, _stdin, argv): Reply => {
    const script = "scripts/ci/verify-gate.sh"
    const options = argv.slice(argv.indexOf("verify:gate") + 1)
    const plan = (world as Engine).script(script, ...options, "--dry-run")
    const heading = `$ ${[`./${script}`, ...options].join(" ")}\n`
    // An option that it doesn't know, say. It has then run nothing.
    if (plan.code !== 0)
      return { out: heading, err: plan.out + ended(plan.code), code: plan.code }
    if (options.includes("--dry-run")) return OWN

    const [stages = "", outside = ""] = plan.out.split(
      /^(?=PR checks outside)/m,
    )
    const [changes = "", ...marked] = stages.split(/^== /m)
    const prints = [{ minutes: 0, out: heading + changes }]
    let minutes = 0
    const results = marked.map((text) => {
      const stage = staged(world, text, fails)
      for (const [at, out] of stage.prints)
        prints.push({ minutes: minutes + at, out })
      minutes += stage.minutes
      return `  ${stage.name}: ${stage.result} (${seconds(stage.minutes)} s)\n`
    })
    const total = `  total: ${seconds(minutes)} s\n`
    const summary = `== verify-gate summary\n${results.join("")}${total}${outside}`
    const isFailed = summary.includes(": failed: ")
    const end = { minutes, ...(isFailed && { err: ended(1), code: 1 }) }
    if (runs) return { ...end, prints, out: summary }
    return { ...end, out: prints.map(({ out }) => out).join("") + summary }
  })
}
/** What pnpm adds when a script fails. */
const ended = (code: number) =>
  `[ELIFECYCLE] Command failed with exit code ${String(code)}.\n`
const seconds = (minutes: number) => String(Math.round(minutes * 60))

/** Runs a stage's commands, up to the one that fails. `text` is the stage as the plan has it. */
function staged(world: World, text: string, fails: Course["fails"]) {
  const [name = "", ...steps] = text.trimEnd().split(/\n */)
  const prints: [minute: number, out: string][] = [[0, `== ${name}\n`]]
  let minutes = 0
  for (const step of steps.filter((each) => !each.startsWith("#"))) {
    const pass = passing(world, step)
    const isEnd = step === fails?.command
    const out = isEnd ? fails.log : (pass?.out ?? "")
    prints.push([minutes, `$ ${step}\n${out}`])
    minutes += pass?.minutes ?? 0.3
    if (isEnd) return { name, minutes, prints, result: `failed: ${step}` }
  }
  return { name, minutes, prints, result: "passed" }
}
