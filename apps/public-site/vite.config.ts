/// <reference types="vitest/config" />
import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"

import adapterStatic from "@sveltejs/adapter-static"
import { sveltekit } from "@sveltejs/kit/vite"
import { svelte } from "@sveltejs/vite-plugin-svelte"
import tailwindcss from "@tailwindcss/vite"
import { svelteTesting } from "@testing-library/svelte/vite"
import { defineConfig, type Plugin, type UserConfig } from "vite"

import { validateSnapshot } from "./scripts/roadmap-schema.ts"
import {
  type DevPorts,
  PUBLIC_SITE_PORTS,
  resolveDevPorts,
} from "../../scripts/worktree/dev-ports.ts"

// The live data is made by `pnpm site:sync` and never committed. ROADMAPS_DATA
// swaps in other data, so unit, end-to-end and visual tests use fixed example
// data that a sheet edit can't change.
const LIVE_DATA = ".data/roadmaps.json"

const DEFAULT_SITE_URL =
  "https://dhcw-digital-health-and-care-wales.github.io/product-roadmaps/"

const kitMocks = fileURLToPath(
  new URL("./src/test/kit-mocks.svelte.ts", import.meta.url),
)

function roadmapsData(file: string): Plugin {
  return {
    name: "roadmaps-data",
    enforce: "pre",
    resolveId(source) {
      if (source !== "virtual:roadmaps") return null
      if (!existsSync(file)) {
        throw new Error(
          `${file} not found. Run \`pnpm site:sync\`, or set ROADMAPS_DATA=e2e/fixtures/roadmaps.json to use the example data.`,
        )
      }
      // Checked here too, so a snapshot made before a format change fails with the
      // schema's message rather than somewhere in the site's code.
      try {
        validateSnapshot(JSON.parse(readFileSync(file, "utf8")))
      } catch (error) {
        throw new Error(`${file}: run \`pnpm site:sync\` to remake it.`, {
          cause: error,
        })
      }
      return resolve(file)
    },
  }
}

// Project site is served from https://<org>.github.io/product-roadmaps/
// so assets must be referenced from that absolute base (`paths.relative: false`).
// A relative base ('./') 404s when the site is accessed without a trailing slash
// or on a client-side deep link, because ./assets/... resolves one directory too high.
export default defineConfig(({ command, mode }) => ({
  define: {
    __SITE_URL__: JSON.stringify(process.env.SITE_URL || DEFAULT_SITE_URL),
  },
  // A worktree's own ports (scripts/worktree/dev-ports.ts), read only to start
  // the dev server or `vite preview`, so a build or a test run needs no ports;
  // strict, so a port in use fails rather than moving where the E2E suite and
  // Lighthouse don't look.
  ...(command === "serve" &&
    mode !== "test" &&
    serverPorts(resolveDevPorts(PUBLIC_SITE_PORTS))),
  plugins: [
    tailwindcss(),
    roadmapsData(
      process.env.ROADMAPS_DATA ??
        (process.env.VITEST ? "e2e/fixtures/roadmaps.json" : LIVE_DATA),
    ),
    ...(mode === "test"
      ? [
          svelte({
            configFile: false,
            compilerOptions: { runes: true },
          }),
          // `resolveBrowser: false` keeps `"browser"` out of Vite's `ssr` environment so
          // `node` SSR tests compile and resolve Svelte's server runtime, while
          // `environments.client` below enables `"browser"` for `jsdom` component & hydration tests.
          svelteTesting({ resolveBrowser: false }),
        ]
      : [
          sveltekit({
            compilerOptions: { runes: true },
            appDir: "assets",
            adapter: adapterStatic({ pages: "dist", assets: "dist" }),
            paths: { base: "/product-roadmaps", relative: false },
            // eslint-disable-next-line @typescript-eslint/no-deprecated -- SvelteKit keeps files.assets; site static files live in public/.
            files: { assets: "public" },
            prerender: { entries: ["*", "/404", "/sitemap.xml"] },
          }),
        ]),
  ],
  ...(mode === "test" && {
    resolve: {
      alias: {
        "$app/state": kitMocks,
        "$app/navigation": kitMocks,
        "$app/paths": kitMocks,
        "$app/env": kitMocks,
      },
    },
    environments: {
      client: {
        resolve: {
          conditions: ["browser", "development", "svelte"],
        },
      },
    },
  }),
  test: {
    // Vitest resets the base to '/'; keep the deployed paths in tests.
    env: { BASE_URL: "/product-roadmaps/" },
    exclude: ["**/node_modules/**", "e2e/**"],
  },
}))

function serverPorts(ports: DevPorts): UserConfig {
  return {
    server: { port: ports.dev, strictPort: true },
    preview: { port: ports.preview, strictPort: true },
  }
}
