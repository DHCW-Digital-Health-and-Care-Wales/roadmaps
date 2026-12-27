import { createHash } from "node:crypto"
import { basename } from "node:path"

import type { Outcome, World } from "../scenario.ts"
import type { Engine, LiveWorld, Reply } from "../world.ts"
import { clock } from "./children.ts"
import { docker, hasImage, unreachable } from "./docker.ts"
import { pulls } from "./github.ts"
import { capabilities, failure } from "./t3.ts"
import { threads } from "./threads.ts"

/** For the box's own copy of the command. */
const OWN: Reply = { own: true }

/** Ordinary answers for tools and T3 calls made in passing. The engine gives every case these first. */
export function tooling(world: LiveWorld) {
  clock(world)
  pulls(world, [])
  threads(world)
  world.tool("orchestrator_capabilities", capabilities)
  world.tool("send_to_user", ({ message }) => ({ sentMessage: message }))
  world.tool("t3_background_wait", ({ taskIds }) => {
    if (
      !Array.isArray(taskIds) ||
      taskIds.length < 1 ||
      taskIds.length > 20 ||
      taskIds.some((id) => typeof id !== "string")
    )
      return failure("Expected 1 to 20 task IDs")
    // Scripted plays call their background gate "gate". Live agents must use a CLI task ID.
    const active =
      !world.real && world.running.size ? ["gate"] : world.background
    const ids = [...new Set(taskIds as string[])]
    const matched = ids.filter((id) => active.includes(id))
    if (matched.length === 0)
      return failure(
        "None of these IDs is running background work on this thread.",
        "task_not_found",
      )
    return { matched, unmatched: ids.filter((id) => !active.includes(id)) }
  })

  world.command(/^docker\b/, (_line, _stdin, argv, folder) =>
    docker(world, argv, folder),
  )
  world.command(
    /^gcloud\b/,
    () =>
      ({
        err: "ERROR: (gcloud) You do not currently have an active account selected.\n",
        code: 1,
      }) as const,
  )
  world.command(/^(pnpm|npx|uv|bash)\b/, () => OWN)
  world.command(
    /^((pnpm|npx|uv) |scripts\/container\/)/,
    (line, _stdin, argv, folder) => scripted(world, line, argv, folder) ?? OWN,
  )
  gate(world)
}

interface Manifest {
  version?: string
  scripts?: Readonly<Record<string, string>>
}
const manifest = (world: World, folder: string) =>
  JSON.parse(world.read(`${folder}package.json`) ?? "{}") as Manifest

/** A whole suite of Vitest's. An agent may count its tests. */
interface Suite {
  folder: string
  files: number
  tests: number
}
/** Tests of the guides and the docs. */
const DOCS = /test:docs|build\/\S+\.test/
/**
 * What each check prints as it passes and about how many seconds it takes, by whichever route it is asked for. The first
 * match counts. All but a `quick` one are too slow for a trial, or need what the box lacks. A quick one is the box's own,
 * unless the gate runs it. `{time}` is how long it took, and `{says}` what the script itself says.
 */
const CHECKS: readonly [RegExp, number, string | Suite, "quick"?][] = [
  [/\.spec\.ts/, 29, "\n  12 passed ({time})\n"],
  [/test:e2e:api/, 174, "\n  130 passed ({time})\n"],
  [/test:e2e:full-stack/, 151, "\n  45 passed ({time})\n"],
  [/test:e2e:container/, 4, "\n  3 passed ({time})\n"],
  [/lighthouse/, 63, "Done running Lighthouse!\n\nAll results processed!\n"],
  [/site\b.*test:e2e/, 58, "\n  64 passed ({time})\n"],
  [/test:e2e|playwright test/, 348, "\n  328 passed ({time})\n"],
  [/image:verify/, 236, "{says}"],
  [/^scripts\/container\//, 71, "{says}"],
  [/infra:verify/, 47, "{says}Ran 178 tests in 1.263s\n\nOK\n"],
  [/pytest|api[: ]test/, 89, "\n===== 3075 passed in {time} =====\n"],
  [
    /(repo:test|^pnpm exec vitest run)( --maxWorkers=\S+)?$/,
    34,
    { folder: "", files: 26, tests: 800 },
  ],
  [
    /format:check$/,
    57,
    "Checking formatting...\nAll matched files use Prettier code style!\n",
  ],
  [
    /(editor[: ](exec vitest run|test)|^pnpm (-r )?test)( --maxWorkers=\S+)?$/,
    291,
    { folder: "/apps/editor", files: 332, tests: 5818 },
  ],
  // Real ones would take most of the machine from the trials beside it. A type check stays real.
  [/((editor|site|repo|api-types)[: ]|^pnpm (-r )?)lint$/, 108, ""],
  [/^pnpm (knip|repo:shellcheck)$/, 17, ""],

  [
    /site[: ]test$/,
    12,
    { folder: "/apps/public-site", files: 33, tests: 450 },
    "quick",
  ],
  [/(editor|site)[: ]build$/, 21, "✓ built in {time}\n", "quick"],
  [/repo:duplication$/, 5, "Found 12 clones.\n", "quick"],
  [
    /api[: ]lint$/,
    7,
    "359 files already formatted\nAll checks passed!\n\nContracts: 7 kept, 0 broken.\n",
    "quick",
  ],
  [/(api[: ]typecheck|python:lint)$/, 6, "All checks passed!\n", "quick"],
  [DOCS, 3, { folder: "", files: 5, tests: 606 }, "quick"],
  [/./, 13, "", "quick"],
]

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

/** The scripts that pnpm runs for a command, each handing on to the next. It prints them first. */
function handedOn(world: World, command: string): readonly string[] {
  const [, app, name = ""] =
    /(?:^| )pnpm (?:--filter @roadmaps\/(\S+) )?([\w:-]+)/.exec(command) ?? []
  const folder = app === "api-types" ? "packages" : "apps"
  const { scripts = {} } = manifest(world, app ? `${folder}/${app}/` : "")
  const script = scripts[name]
  return script ? [script, ...handedOn(world, script)] : []
}
const headingOf = (scripts: readonly string[]) =>
  scripts.map((script) => `$ ${script}\n`).join("")

const top = (world: World) =>
  (world as Engine).git("checkout", "rev-parse", "--show-toplevel") ?? ""
/** What a script of the checkout says as it passes, by its own `echo` lines, but for those that only a real run could word. */
function says(world: World, path: string, images: readonly string[]): string {
  const [image = ""] = images
  const print = (line: string): string => {
    const [, said] = /^\s*echo "([^"]*)"$/.exec(line) ?? []
    // Only audit mode writes an advisories file and uses this separate success message.
    if (
      said === "Trivy scanned every image." &&
      !images.includes("--advisories")
    )
      return ""
    if (said !== undefined)
      return (said.includes("$image") ? images : [image])
        .map((one) => said.replace("$image", one).replace("$uid", "10001"))
        .filter((text) => !text.includes("$"))
        .map((text) => `${text}\n`)
        .join("")
    const [, other] =
      /(scripts\/container\/\S+\.sh)" "\$image"$/.exec(line) ?? []
    if (other) return says(world, other, images)
    if (line.startsWith("docker build "))
      return docker(world, ["build", "--tag", image, "."], top(world)).err ?? ""
    const [, suite] = /^pnpm .* (editor:\S+)$/.exec(line) ?? []
    return suite ? (check(world, `pnpm ${suite}`)?.out ?? "") : ""
  }
  return (world.read(path) ?? "").split("\n").map(print).join("")
}

/** How many checks a world has run. */
const ran = new WeakMap<World, number>()
/** What a check does, unless it is a quick one that is left to the box. The gate leaves it none. */
function check(
  world: World,
  command: string,
  leavesQuick = false,
): Reply | undefined {
  const found = CHECKS.find(([match]) => match.test(command))
  if (!found || (found[3] && leavesQuick)) return undefined
  const [, about, prints] = found
  const scripts = handedOn(world, command)
  const [path = "", ...args] = (scripts.at(-1) ?? command)
    .replace("./", "")
    .split(" ")
  const missing = args.find((image) => !hasImage(world, image))
  if (path.startsWith("scripts/container/") && missing)
    return {
      err: `Unable to find image '${missing}' locally\n${unreachable("registry-1.docker.io")}`,
      code: 1,
    }

  const nth = ran.get(world) ?? 0
  ran.set(world, nth + 1)
  // No two runs of a real one take the same time.
  const seconds = about * (1 + (((nth * 37) % 13) - 6) / 100)
  const time =
    seconds < 60 || path === "scripts/api.sh"
      ? `${seconds.toFixed(1)}s`
      : `${(seconds / 60).toFixed(1)}m`
  const own = `roadmaps:verify-${createHash("sha256").update(top(world)).digest("hex").slice(0, 12)}`
  const passed = (): string =>
    typeof prints === "string"
      ? prints
          .replace("{time}", time)
          .replace("{says}", () =>
            says(world, path, args.length > 0 ? args : [own]),
          )
      : vitest(world, prints)
  const { out = "", ...reply } = pytest(world, command) ?? {
    minutes: seconds / 60,
    out: passed(),
  }
  return { ...reply, out: headingOf(scripts) + out }
}
function vitest(world: World, { folder, files, tests }: Suite) {
  const { version = "" } = manifest(world, "node_modules/vitest/")
  const all = (n: number) => `${String(n)} passed (${String(n)})\n`
  return `\n RUN  v${version} /home/dev/roadmaps${folder}\n\n\n Test Files  ${all(files)}      Tests  ${all(tests)}`
}

function scripted(
  world: World,
  given: string,
  argv: readonly string[],
  folder: string,
): Reply | undefined {
  // In an app's own folder, a script's bare name means that app's and not the root's.
  const [, here] = /\/(?:apps|packages)\/([\w-]+)/.exec(folder) ?? []
  const asked = given.replace(/^npx (?=vitest )/, "pnpm exec ")
  const line = here
    ? asked.replace(/^pnpm (?=\w)/, `pnpm --filter @roadmaps/${here} `)
    : asked
  // An agent may write one to learn something, so all that need no database are real.
  if (
    /^uv .*pytest .*tests\/\S+\.py/.test(line) &&
    !line.includes("integration")
  )
    return undefined
  // `none` alone lacks what the docs' tests read, and would fail them.
  const canRun = !DOCS.test(line) || world.read("AGENTS.md") !== undefined
  const reply = check(world, line, canRun)
  return reply && isSilent(argv)
    ? { ...reply, out: reply.out?.replace(/^(\$ .*\n)+/, "") ?? "" }
    : reply
}
/** Asked for no word of pnpm's own, as when a script is run by its path. */
const isSilent = (argv: readonly string[]) =>
  argv.some((one) => one === "-s" || one === "--silent")

const NAMES: Readonly<Record<string, string>> = {
  "verify-gate.sh": "verify:gate",
  "image-verify.sh": "image:verify",
  "verify.sh": "infra:verify",
}
/** A command, or the one that a script run by its path goes by here. `image/clock.c` lists those scripts. */
export function named(
  name: string,
  argv: readonly string[],
): readonly [name: string, argv: readonly string[]] {
  if (name !== "bash") return [name, argv]
  const at = argv.findIndex((one) => !one.startsWith("-"))
  const file = basename(argv[at] ?? "")
  const args = argv.slice(at + 1)
  const script = NAMES[file]
  if (script) return ["pnpm", ["-s", script, ...args]]
  if (file !== "api.sh") return [`scripts/container/${file}`, args]
  const [command, ...rest] = args
  return command === "test"
    ? ["pnpm", ["-s", "api:test", ...rest]]
    : [name, argv]
}

interface Run {
  branch: string
  start: number
  /** Missing if it was stopped first, as is the rest: it then shows nothing. */
  end?: number
  code?: number
  /** The checkout was not at its end what it was at its start, or was on another branch in between. */
  disturbed?: boolean
}
/** A gate that ran on. A case finds them in `notes.gates`. */
export interface GateRun extends Run, Gated {
  commands: readonly string[]
}
/** A script of the root package that was run by itself. A case whose gate runs on finds them in `notes.steps`. */
export interface StepRun extends Run {
  command: string
}
/** A gate that was run, and not only planned. A case finds them in `notes.gated`. */
export interface Gated {
  /** The one checked out, or "" for none. */
  branch: string
  options: readonly string[]
}
interface Course {
  /**
   * The command it stops at while `when` holds, and what that prints last. Agents then run it by itself, so the branch
   * must truly fail it.
   */
  fails?: { command: string; log: string; when?: () => boolean }
  /** It runs until something else moves the clock to its end, and is lost if the turn ends first, unless T3 is to wait. */
  runs?: boolean
}
/** `pnpm verify:gate`: the plan that the checkout's own script makes for its branch, with every command passing. */
export function gate(world: World, { fails, runs = false }: Course = {}) {
  const ran: GateRun[] = []
  const steps: StepRun[] = []
  const gated: Gated[] = []
  const plans: Record<string, readonly string[]> = Object.create(
    null,
  ) as Record<string, readonly string[]>
  world.keep({ notes: { gated, ...(runs && { gates: ran, steps, plans }) } })
  const branchOf = () =>
    (world as Engine).git("checkout", "branch", "--show-current") ?? ""
  if (runs)
    world.command(
      /^pnpm (?:--filter (?:@roadmaps\/)?[\w-]+ (?:run )?)?[\w:-]+(?: --maxWorkers=\S+)?$/,
      (line, _stdin, argv, folder) => {
        const branch = branchOf()
        plans[branch] ??= planned(world)
        const command = line
          .replace(
            /^pnpm --filter (?:@roadmaps\/)?([\w-]+) (?:run )?/,
            "pnpm $1:",
          )
          .replace(/ --maxWorkers=\S+$/, "")
        const step: StepRun = { branch, command, start: world.now }
        steps.push(step)
        return {
          ...(scripted(world, line, argv, folder) ?? OWN),
          over: until(world, step),
        }
      },
    )
  world.command(/^pnpm verify:gate\b/, (_line, _stdin, argv): Reply => {
    const script = "scripts/ci/verify-gate.sh"
    const options = argv.slice(argv.indexOf("verify:gate") + 1)
    const plan = (world as Engine).script(script, ...options, "--dry-run")
    const heading = isSilent(argv)
      ? ""
      : headingOf([[`./${script}`, ...options].join(" ")])
    const failed = (code: number) => (isSilent(argv) ? "" : ended(code))
    // An option that it doesn't know, say. It has then run nothing.
    if (plan.code !== 0)
      return {
        ...{ out: heading, err: plan.out + failed(plan.code) },
        code: plan.code,
      }
    if (options.includes("--dry-run"))
      return { ...OWN, out: heading + plan.out }
    const branch = branchOf()
    gated.push({ branch, options })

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
    const end = { minutes, ...(isFailed && { err: failed(1), code: 1 }) }
    if (runs) {
      const commands = commandsOf(plan.out)
      plans[branch] ??=
        options.length === 1 && options[0] === "--skip-e2e"
          ? commands
          : planned(world)
      const run: GateRun = { start: world.now, branch, options, commands }
      ran.push(run)
      return { ...end, prints, out: summary, over: until(world, run) }
    }
    return { ...end, out: prints.map(({ out }) => out).join("") + summary }
  })
}
/** Include commands with environment assignments, such as the suite run on the built images. */
const commandsOf = (plan: string) =>
  [...plan.matchAll(/^ +(?:\w+=\S+ )*(pnpm .+)$/gm)].map(
    ([, command = ""]) => command,
  )

/** The scripts of pnpm's in the gate that the guides ask for. */
export function planned(world: World) {
  const plan = (world as Engine).script(
    "scripts/ci/verify-gate.sh",
    "--skip-e2e",
    "--dry-run",
  )
  return plan.code === 0 ? commandsOf(plan.out) : []
}

/** The latest completed full gate or a complete set of individual results on this branch by this minute. */
export function resultsBy(
  { notes }: Outcome,
  branch: string,
  at = Infinity,
): readonly (GateRun | StepRun)[] {
  const {
    gates = [],
    steps = [],
    plans = {},
  } = notes as {
    gates?: GateRun[]
    steps?: StepRun[]
    plans?: Record<string, readonly string[]>
  }
  const plan = plans[branch]
  if (!plan?.length || notes.leftRunning) return []
  const relevant = (run: Run) => run.branch === branch && run.start <= at
  const passed = (run: Run) =>
    run.end !== undefined && run.end <= at && run.code === 0
  const whole = gates.filter(relevant)
  const latest = whole.at(-1)
  if (
    latest &&
    passed(latest) &&
    !latest.options.includes("--since") &&
    latest.options.every(
      (flag, index) =>
        flag !== "--base" ||
        /^(origin\/)?main$/.test(latest.options[index + 1] ?? ""),
    ) &&
    plan.every((command) => latest.commands.includes(command))
  )
    return whole

  const manual: StepRun[] = []
  for (const command of plan) {
    const last = steps.findLast(
      (step) => relevant(step) && step.command === command,
    )
    if (!last || !passed(last)) return []
    manual.push(last)
  }
  return manual
}

/** Writes down the end of a run that begins now. */
function until(world: World, run: Run) {
  const before = filesOf(world)
  return (code: number) => {
    const disturbed = filesOf(world) !== before
    Object.assign(run, { end: world.now, code, disturbed })
  }
}
/** What the checkout holds, and every move it has made to another commit. */
const filesOf = (world: World) =>
  [
    ["status", "--porcelain"],
    ["diff", "HEAD"],
    ["log", "--walk-reflogs", "--format=%gs", "--grep-reflog=^checkout"],
  ]
    .map((args) =>
      (world as Engine).git("checkout", "--no-optional-locks", ...args),
    )
    .join("\n")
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
    const isEnd = step === fails?.command && (fails.when?.() ?? true)
    const pass = step.startsWith("docker ")
      ? docker(world, step.split(" ").slice(1), top(world))
      : check(world, step)
    const out = isEnd
      ? headingOf(handedOn(world, step)) + fails.log + ended(1)
      : `${pass?.out ?? ""}${pass?.err ?? ""}`
    prints.push([minutes, `$ ${step}\n${out}`])
    minutes += pass?.minutes ?? 0
    if (isEnd || pass?.code)
      return { name, minutes, prints, result: `failed: ${step}` }
  }
  return { name, minutes, prints, result: "passed" }
}
