import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import adapterStatic from "@sveltejs/adapter-static"
import { sveltekit } from "@sveltejs/kit/vite"
import { svelte } from "@sveltejs/vite-plugin-svelte"
import tailwindcss from "@tailwindcss/vite"
import { svelteTesting } from "@testing-library/svelte/vite"
import type { UserConfig } from "vite"
import { defineConfig } from "vitest/config"

import { apiProxy } from "./build/api-proxy.ts"
import { cspSafeAnnouncerPlugin } from "./build/csp-safe-announcer-plugin.ts"
import { resolveBasePath } from "./build/resolve-base-path.ts"
import { resolveBuildVersion } from "./build/resolve-build-version.ts"
import {
  type DevPorts,
  EDITOR_PORTS,
  resolveDevPorts,
} from "../../scripts/worktree/dev-ports.ts"

const { version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string }

const kitMocks = fileURLToPath(
  new URL("./src/test/kit-mocks.svelte.ts", import.meta.url),
)

function resolveBuildDirs(variant: string | undefined): {
  readonly outDir: string
  readonly distDir: string
} {
  switch (variant) {
    case undefined:
    case "":
      return { outDir: ".svelte-kit", distDir: "dist" }
    case "api":
      return { outDir: ".svelte-kit-api", distDir: "dist-api" }
    case "full-stack":
      return { outDir: ".svelte-kit-full-stack", distDir: "dist-full-stack" }
    default:
      throw new Error(
        `Unsupported EDITOR_BUILD_VARIANT "${variant}" (expected "api", "full-stack", or unset)`,
      )
  }
}

function toKitBase(basePath: string): "" | `/${string}` {
  if (basePath === "/") return ""
  const trimmed = basePath.slice(0, -1)
  if (!trimmed.startsWith("/")) {
    throw new Error(`Expected base path starting with "/", got "${basePath}"`)
  }
  return trimmed as `/${string}`
}

// https://vite.dev/config/
export default defineConfig(({ command, mode, isPreview }) => {
  // GitHub Pages project sites live under /<repo>/ (ADR-007).
  const basePath = resolveBasePath(process.env)
  const kitBase = toKitBase(basePath)
  const { outDir, distDir } = resolveBuildDirs(process.env.EDITOR_BUILD_VARIANT)

  // Serve the adapted static output (`dist`, `dist-api`, `dist-full-stack`) directly rather
  // than SvelteKit's `.svelte-kit*/output` preview middleware, so preview and E2E suites
  // exercise the exact static files `adapter-static` writes alongside Vite's `/api` proxy.
  if (isPreview) {
    return {
      base: basePath,
      build: { outDir: distDir },
      ...serverPorts(resolveDevPorts(EDITOR_PORTS)),
    }
  }

  return {
    // The footer's version: the package version and commit of a CI build, "dev" locally.
    define: {
      __APP_VERSION__: JSON.stringify(
        resolveBuildVersion(version, process.env),
      ),
    },
    plugins: [
      ...(mode === "test"
        ? [
            svelte({
              configFile: false,
              compilerOptions: { runes: true },
            }),
            // `resolveBrowser: false` keeps `"browser"` out of Vite's `ssr` conditions (which
            // Vitest passes to Node workers as `--conditions`, breaking `msw/node`'s
            // `@mswjs/interceptors/ClientRequest` subpath). Instead, `environments.client` below
            // enables `"browser"` for inlined Svelte modules in `jsdom` tests only.
            svelteTesting({ resolveBrowser: false }),
          ]
        : [
            cspSafeAnnouncerPlugin(),
            sveltekit({
              compilerOptions: { runes: true },
              outDir,
              appDir: "assets",
              // eslint-disable-next-line @typescript-eslint/no-deprecated -- SvelteKit keeps files.assets; editor static files live in public/ (ADR-005, .dockerignore).
              files: { assets: "public" },
              paths: { base: kitBase, relative: false },
              router: { type: "hash" },
              adapter: adapterStatic({ pages: distDir, assets: distDir }),
            }),
          ]),
      tailwindcss(),
    ],
    ...(mode === "test" && {
      environments: {
        client: {
          resolve: {
            conditions: ["browser", "development", "svelte"],
          },
        },
      },
    }),
    resolve: {
      tsconfigPaths: true,
      // Vite 8's oxc-resolver does not apply tsconfig paths to `.svelte` importers.
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
        ...(mode === "test" && {
          "$app/state": kitMocks,
          "$app/navigation": kitMocks,
          "$app/paths": kitMocks,
          "$app/env": kitMocks,
        }),
      },
    },
    // A parallel worktree's own ports, from the .env.worktree that the worktree script
    // (scripts/worktree/worktree.sh) writes at the repository's root, else (in a main
    // checkout) 5173 and 4173; read only to start the dev server or `vite preview`, so a
    // build or a test run needs no ports.
    ...(command === "serve" &&
      mode !== "test" &&
      serverPorts(resolveDevPorts(EDITOR_PORTS))),
    build: {
      // Every asset a file of its own, never a `data:` URI, so the CSP the API serves the
      // editor with holds `img-src 'self'` and `font-src 'self'` (STY-118 D6).
      assetsInlineLimit: 0,
    },
    test: {
      environment: "jsdom",
      // Unit and component tests only; Playwright runs tests/e2e.
      include: [
        "src/**/*.test.{ts,svelte}",
        "build/**/*.test.ts",
        "tests/fixtures/**/*.test.ts",
      ],
      setupFiles: ["./src/test/setup.ts"],
      // Fake timers fake only these unless a test names others in its own `toFake`: never
      // `setInterval`, since jsdom runs animation frames on a Node interval, and faking it
      // while a frame is pending strands jsdom's frame loop on the fake clock, so no later
      // test in the file can open a Bits UI menu or dialog (found in STY-107; review by
      // 2027-02-28). Animation frames, `performance`, `Intl` and `Temporal` stay real too.
      // A list, not `toNotFake`: a call's own `toFake` can't be combined with that.
      fakeTimers: {
        toFake: [
          "setTimeout",
          "clearTimeout",
          "setImmediate",
          "clearImmediate",
          "Date",
        ],
      },
      // A page test drives the whole app in jsdom: up to 3 s on an idle host, and two to
      // three times that on a busy one. The budget catches a hang, not a slow page
      // (DEF-022); Testing Library's waits are set in the setup file.
      testTimeout: 15_000,
      // Vitest empties the stylesheets it doesn't process, `?raw` imports included; the
      // token tests read the text of every stylesheet in src/ and of the pinned DHCW
      // release's Sass.
      css: {
        include: [
          /\/src\/.+\.(?:css|scss|sass|less|styl|stylus|pcss|postcss)(?:\?|$)/,
          /node_modules\/dhcw-design-system\/src\/.+\.scss/,
        ],
      },
      // Hermetic placeholder config so modules importing `@/app/config` load in tests.
      env: {
        VITE_GOOGLE_CLIENT_ID: "test-client-id.apps.googleusercontent.com",
        VITE_GOOGLE_SPREADSHEET_ID: "test-spreadsheet-id",
      },
    },
  }
})

// Strict, so a busy port fails instead of drifting onto another worktree's port or onto
// an origin the OAuth client does not list.
function serverPorts(ports: DevPorts): UserConfig {
  return {
    server: {
      port: ports.dev,
      strictPort: true,
      // To this worktree's API, else port 8000's.
      proxy: apiProxy(),
    },
    preview: { port: ports.preview, strictPort: true },
  }
}
