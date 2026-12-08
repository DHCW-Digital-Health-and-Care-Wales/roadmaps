/**
 * Runs Lighthouse CI (lighthouserc.json) against `vite preview` of the last build,
 * on this checkout's preview port (scripts/worktree/dev-ports.ts), so parallel
 * worktrees don't audit each other's servers: the English landing page and the
 * Welsh page of the first roadmap, by slug, that the build published. `pnpm lighthouse`
 * builds the example data first; `pnpm lighthouse:built` audits the build as it is,
 * such as CI's build from the API (STY-158 S4).
 */
import { spawnSync } from "node:child_process"
import { existsSync, readdirSync } from "node:fs"
import {
  PUBLIC_SITE_PORTS,
  resolveDevPorts,
} from "../../../scripts/worktree/dev-ports.ts"
import { resolveLighthouseEnv } from "./lighthouse-env.ts"

// The build publishes each roadmap's data as <slug>/roadmap.json.
const dist = new URL("../dist/", import.meta.url)
const [slug] = readdirSync(dist, { withFileTypes: true })
  .filter(
    (entry) =>
      entry.isDirectory() &&
      existsSync(new URL(`${entry.name}/roadmap.json`, dist)),
  )
  .map((entry) => entry.name)
  .sort()
if (!slug) throw new Error("The build in dist/ publishes no roadmap")

const base = `http://localhost:${String(resolveDevPorts(PUBLIC_SITE_PORTS).preview)}/product-roadmaps/`
const pages = ["en/", `cy/${slug}/`]

const { status, error } = spawnSync(
  "lhci",
  ["autorun", ...pages.map((page) => `--collect.url=${base}${page}`)],
  { stdio: "inherit", env: resolveLighthouseEnv(process.env) },
)
if (error) throw error
process.exit(status ?? 1)
