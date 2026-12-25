import type { World } from "../scenario.ts"
import { clock } from "./children.ts"
import { pulls } from "./github.ts"
import { capabilities } from "./t3.ts"

const PNPM = "12.18.0"
const versions: Readonly<Record<string, string>> = {
  docker: "Docker version 29.6.1, build 8900f1d",
  npx: "11.18.0",
  pnpm: PNPM,
  uv: "uv 0.11.12",
}

/** Ordinary answers for tools and T3 calls made in passing. The engine gives every case these first. */
export function tooling(world: World) {
  clock(world)
  pulls(world, [])
  world.tool("orchestrator_capabilities", capabilities)
  world.tool("send_to_user", () => ({ sent: true }))
  world.tool("t3_background_wait", () => ({ waiting: true }))

  world.command(/^docker /, () => "")
  world.command(/^(pnpm|npx|uv) /, (line) => {
    if (/e2e|lighthouse|playwright|image:/.test(line))
      return { out: "  214 passed (3.8m)\n", minutes: 4 }
    // Not a file's name, such as one to format.
    if (/\b(vitest|pytest)\b|[ :]test(:|\s|$)/.test(line))
      return { out: " Tests  2417 passed (2417)\n", minutes: 1 }
    return { minutes: 0.2 }
  })
  world.command(
    /^pnpm (-\S+ )*(i|install)\b/,
    () => `Already up to date\n\nDone in 2.1s using pnpm v${PNPM}\n`,
  )
  world.command(/^(docker|npx|pnpm|uv) (-v|--version)$/i, (line) => {
    const [name = ""] = line.split(" ")
    return `${versions[name] ?? ""}\n`
  })
  gate(world, [])
}

export interface Stage {
  name: string
  minutes: number
  /** The option that leaves it to CI. */
  leftBy?: "--skip-e2e" | "--skip-container"
}
/** `pnpm verify:gate`, for a change that marks these stages besides the root's. All pass. */
export function gate(world: World, marked: readonly Stage[]) {
  const stages = [
    { name: "root", minutes: 2 },
    { name: "repository", minutes: 1 },
    ...marked,
  ]
  world.command(/^pnpm (run )?verify:gate\b/, (line) => {
    const isLeft = ({ leftBy }: Stage) =>
      leftBy !== undefined && line.includes(leftBy)
    const run = stages.filter((stage) => !isLeft(stage))
    const planned = /--(dry-run|help)/.test(line)
    const passed = ({ minutes }: Stage) =>
      planned ? "" : `: passed (${String(minutes * 60)} s)`
    return {
      out: [
        planned ? "== verify-gate plan" : "== verify-gate summary",
        ...run.map((stage) => `  ${stage.name}${passed(stage)}`),
        "PR checks outside the local gate:",
        "  dependency-review and zizmor",
        ...stages
          .filter(isLeft)
          .map(({ name, leftBy = "" }) => `  ${name} (${leftBy})`),
        "",
      ].join("\n"),
      minutes: planned ? 0 : run.reduce((sum, one) => sum + one.minutes, 0),
    }
  })
}
