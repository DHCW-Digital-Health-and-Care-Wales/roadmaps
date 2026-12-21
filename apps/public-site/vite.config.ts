/// <reference types="vitest/config" />
import { existsSync, readFileSync, statSync } from "node:fs"
import { join, resolve } from "node:path"
import { defineConfig, type Plugin, type UserConfig } from "vite"
import globalData from "@csstools/postcss-global-data"
import customMedia from "postcss-custom-media"
import react from "@vitejs/plugin-react"
import { validateSnapshot } from "./scripts/roadmap-schema.ts"
import { roadmapJson } from "./src/lib/roadmap-data.ts"
import type { Roadmap } from "./src/lib/types.ts"
import {
  type DevPorts,
  PUBLIC_SITE_PORTS,
  resolveDevPorts,
} from "../../scripts/worktree/dev-ports.ts"

// Project site is served from https://<org>.github.io/product-roadmaps/
// so assets must be referenced from that absolute base. A relative base ('./')
// 404s when the site is accessed without a trailing slash or on a client-side
// deep link, because ./assets/... then resolves one directory too high.
const BASE = "/product-roadmaps/"
const CLIENT_DATA_PATH = `${BASE}roadmaps.json`
const VIRTUAL_URL_ID = "\0virtual:roadmaps-url"
const ROADMAP_JSON_ROUTE = new RegExp(`^${BASE}([^/]+)/roadmap\\.json$`)

// The live data is made by `pnpm site:sync` and never committed. ROADMAPS_DATA
// swaps in other data, so unit, end-to-end and visual tests use fixed example
// data that a sheet edit can't change.
const LIVE_DATA = ".data/roadmaps.json"

function readValidatedSnapshot(file: string): Roadmap[] {
  if (!existsSync(file)) {
    throw new Error(
      `${file} not found. Run \`pnpm site:sync\`, or set ROADMAPS_DATA=e2e/fixtures/roadmaps.json to use the example data.`,
    )
  }
  // Checked here too, so a snapshot made before a format change fails with the
  // schema's message rather than somewhere in the site's code.
  try {
    return validateSnapshot(JSON.parse(readFileSync(file, "utf8")))
  } catch (error) {
    throw new Error(`${file}: run \`pnpm site:sync\` to remake it.`, {
      cause: error,
    })
  }
}

function roadmapsData(file: string, command: "build" | "serve"): Plugin {
  return {
    name: "roadmaps-data",
    enforce: "pre",
    resolveId(source) {
      if (source === "virtual:roadmaps") {
        readValidatedSnapshot(file)
        return resolve(file)
      }
      if (source === "virtual:roadmaps-url") {
        return VIRTUAL_URL_ID
      }
      return null
    },
    load(id) {
      if (id !== VIRTUAL_URL_ID) return null
      const roadmaps = readValidatedSnapshot(file)
      if (command === "build") {
        const refId = this.emitFile({
          type: "asset",
          name: "roadmaps.json",
          source: JSON.stringify(roadmaps),
        })
        return `export default import.meta.ROLLUP_FILE_URL_${refId}`
      }
      return `export default ${JSON.stringify(CLIENT_DATA_PATH)}`
    },
    // The build writes these files (scripts/prerender.ts and the asset above); serve them in dev too.
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const [path = ""] = (req.url ?? "").split("?")
        if (path === CLIENT_DATA_PATH && existsSync(file)) {
          res.setHeader("Content-Type", "application/json")
          res.end(JSON.stringify(readValidatedSnapshot(file)))
          return
        }
        const slug = ROADMAP_JSON_ROUTE.exec(path)?.[1]
        if (!slug || !existsSync(file)) {
          next()
          return
        }
        const roadmaps = JSON.parse(readFileSync(file, "utf8")) as Roadmap[]
        const roadmap = roadmaps.find(
          (r) => r.slug === decodeURIComponent(slug),
        )
        if (!roadmap) {
          next()
          return
        }
        res.setHeader("Content-Type", "application/json")
        res.end(roadmapJson(roadmap))
      })
    },
  }
}

// Like GitHub Pages, serve 404.html for missing pages in `vite preview`, instead
// of Vite's fallback to the root index.html.
function pagesNotFound(): Plugin {
  return {
    name: "pages-not-found",
    configurePreviewServer(server) {
      const dist = resolve(server.config.root, server.config.build.outDir)
      const { base } = server.config
      server.middlewares.use((req, res, next) => {
        const [path = ""] = (req.url ?? "").split("?")
        if (!path.startsWith(base)) {
          next()
          return
        }
        let file: string
        try {
          file = resolve(dist, decodeURIComponent(path.slice(base.length)))
        } catch {
          next()
          return
        }
        const exists =
          existsSync(file) &&
          (statSync(file).isFile() || existsSync(join(file, "index.html")))
        if (exists || !file.startsWith(dist)) {
          next()
          return
        }
        res.statusCode = 404
        res.setHeader("Content-Type", "text/html")
        res.end(readFileSync(join(dist, "404.html")))
      })
    },
  }
}

export default defineConfig(({ command, mode }) => ({
  base: BASE,
  css: {
    postcss: {
      plugins: [
        globalData({
          files: [resolve(import.meta.dirname, "src/breakpoints.css")],
        }),
        customMedia(),
      ],
    },
  },
  // A worktree's own ports (scripts/worktree/dev-ports.ts), read only to start
  // the dev server or `vite preview`, so a build or a test run needs no ports;
  // strict, so a port in use fails rather than moving where the E2E suite and
  // Lighthouse don't look.
  ...(command === "serve" &&
    mode !== "test" &&
    serverPorts(resolveDevPorts(PUBLIC_SITE_PORTS))),
  plugins: [
    react(),
    pagesNotFound(),
    roadmapsData(
      process.env.ROADMAPS_DATA ??
        (process.env.VITEST ? "e2e/fixtures/roadmaps.json" : LIVE_DATA),
      command,
    ),
  ],
  test: {
    // Vitest resets the base to '/'; keep the deployed paths in tests.
    env: { BASE_URL: BASE },
    setupFiles: ["./src/test-setup.ts"],
    exclude: ["**/node_modules/**", "e2e/**"],
  },
}))

function serverPorts(ports: DevPorts): UserConfig {
  return {
    server: { port: ports.dev, strictPort: true },
    preview: { port: ports.preview, strictPort: true },
  }
}
