import type { World } from "../scenario.ts"
import type { Engine, Reply } from "../world.ts"
import { clock } from "./children.ts"
import { pulls } from "./github.ts"
import { capabilities } from "./t3.ts"
import { threadsOf } from "./threads.ts"

/** For the box's own copy of the command. */
const OWN: Reply = { own: true }

/** Ordinary answers for tools and T3 calls made in passing. The engine gives every case these first. */
export function tooling(world: World) {
  clock(world)
  pulls(world, [])
  threadsOf(world)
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
/** Checks too slow for a trial, or that need what the box lacks: the minutes each takes, and its end. The first match counts. */
const SLOW: readonly [RegExp, number, string | Suite][] = [
  [/\.spec\.ts/, 0.5, "\n  12 passed (29.4s)\n"],
  [/test:e2e:api/, 3, "\n  130 passed (2.9m)\n"],
  [/site\b.*test:e2e/, 1, "\n  64 passed (58.2s)\n"],
  [/test:e2e|playwright test|lighthouse/, 6, "\n  328 passed (5.8m)\n"],
  [/(image|infra):verify/, 6, "All checks passed.\n"],
  [/pytest|api[: ]test/, 1.5, "\n===== 3075 passed in 89.29s =====\n"],
  [/\bapi:(db|migrate|seed)/, 0.2, ""],
  [DOCS, 0.05, { folder: "", files: 5, tests: 606 }],
  [/repo:test$/, 0.6, { folder: "", files: 25, tests: 959 }],
  [
    /format:check$/,
    1,
    "Checking formatting...\nAll matched files use Prettier code style!\n",
  ],
  [
    /(editor[: ]|^pnpm (-r |run )?)(exec vitest run|test)( --maxWorkers=\S+)?$/,
    5,
    { folder: "/apps/editor", files: 332, tests: 5818 },
  ],
  [/(editor[: ]|^pnpm (-r |run )?)lint$/, 2, ""],
]
interface Manifest {
  version?: string
  scripts?: Readonly<Record<string, string>>
}
const manifest = (world: World, folder: string) =>
  JSON.parse(world.read(`${folder}package.json`) ?? "{}") as Manifest

/** What pytest prints for the test files a command names. One of the agent's own, not yet committed, needs a database. */
function pytest(world: World, command: string): Reply | undefined {
  // Each may name one test, as `tests/test_a.py::test_b[one]`.
  const files = [...command.matchAll(/(tests\/[^\s:]+\.py)(?:::(test_\w+))?/g)]
  if (!files.length) return undefined
  const { git } = world as Engine
  const isOwn = (file = "") =>
    git("checkout", "cat-file", "-e", `HEAD:apps/api/${file}`) === undefined
  if (files.some(([, file]) => isOwn(file)))
    return { err: unreachable("registry-1.docker.io") + ended(1), code: 1 }
  const [, wanted = ""] = /-k[ =]?["']?(\w+)/.exec(command) ?? []
  const names = files.flatMap(([, file = "", one]) => {
    const text = world.read(`apps/api/${file}`) ?? ""
    const all = text.match(/(?<=^(async )?def )test_\w+/gm) ?? []
    return one ? all.filter((name) => name === one) : all
  })
  const run = names.filter((name) => name.includes(wanted)).length
  const others = names.length - run
  const left = others ? `, ${String(others)} deselected` : ""
  const out = `\n===== ${String(run)} passed${left} in 14.62s =====\n`
  return { minutes: 0.5, out }
}

/** What a slow check prints, and how long it takes. */
function passing(world: World, command: string): Reply | undefined {
  const found = SLOW.find(([match]) => match.test(command))
  if (!found) return undefined
  const some = pytest(world, command)
  if (some) return some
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
  return pass && { ...pass, out: heading("", script) + (pass.out ?? "") }
}

const unreachable = (host: string) =>
  `Error response from daemon: Get "https://${host}/v2/": dial tcp: lookup ${host}: no such host\n`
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
    return { err: unreachable(named ?? "registry-1.docker.io"), code: 1 }
  }
  if (/^(exec|stop|rm|logs|inspect|start|kill)$/.test(command)) {
    const name = about.split(" ").find((word) => !word.startsWith("-")) ?? ""
    const err = `Error response from daemon: No such container: ${name}\n`
    return { err, code: 1 }
  }
  return { out: "" }
}

/** `pnpm verify:gate`: the plan that the checkout's own script makes for its branch, with every command passing. */
export function gate(world: World) {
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
    const passed = marked.map((text) => staged(world, text))
    const minutes = passed.reduce((sum, stage) => sum + stage.minutes, 0)
    const results = passed.map(
      (stage) => `  ${stage.name}: passed (${seconds(stage.minutes)} s)\n`,
    )
    const total = `  total: ${seconds(minutes)} s\n`
    const summary = `== verify-gate summary\n${results.join("")}${total}${outside}`
    const log = passed.map(({ out }) => out).join("")
    return { minutes, out: heading + changes + log + summary }
  })
}
/** What pnpm adds when a script fails. */
const ended = (code: number) =>
  `[ELIFECYCLE] Command failed with exit code ${String(code)}.\n`
const seconds = (minutes: number) => String(Math.round(minutes * 60))

/** Runs a stage's commands. `text` is the stage as the plan has it. */
function staged(world: World, text: string) {
  const [name = "", ...steps] = text.trimEnd().split(/\n */)
  let [minutes, out] = [0, `== ${name}\n`]
  for (const step of steps.filter((each) => !each.startsWith("#"))) {
    const pass = passing(world, step)
    out += `$ ${step}\n${pass?.out ?? ""}`
    minutes += pass?.minutes ?? 0.3
  }
  return { name, minutes, out }
}
