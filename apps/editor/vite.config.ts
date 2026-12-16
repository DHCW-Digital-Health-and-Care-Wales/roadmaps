import { accessSync, readFileSync } from "node:fs"

import babel from "@rolldown/plugin-babel"
import tailwindcss from "@tailwindcss/vite"
import { tanstackRouter } from "@tanstack/router-plugin/vite"
import react, { reactCompilerPreset } from "@vitejs/plugin-react"
import type { UserConfig } from "vite"
import { defineConfig } from "vitest/config"

import { apiProxy } from "./build/api-proxy.ts"
import { resolveBasePath } from "./build/resolve-base-path.ts"
import { resolveBuildVersion } from "./build/resolve-build-version.ts"
import {
  type DevPorts,
  EDITOR_PORTS,
  resolveDevPorts,
} from "../../scripts/worktree/dev-ports.ts"

// Until STY-201 imports the CSS, exercise the filtered install without styling the app.
accessSync(new URL(import.meta.resolve("@roadmaps/design-tokens/tokens.css")))

const { version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string }
// https://vite.dev/config/
export default defineConfig(({ command, mode }) => ({
  // GitHub Pages project sites live under /<repo>/ (ADR-007).
  base: resolveBasePath(process.env),
  // The footer's version: the package version and commit of a CI build, "dev" locally.
  define: {
    __APP_VERSION__: JSON.stringify(resolveBuildVersion(version, process.env)),
  },
  plugins: [
    // Must come before the React plugin (TanStack Router docs). Under Vitest, routes load
    // eagerly, with no code splitting, so a file's first test does not pay to import its
    // pages (DEF-022).
    tanstackRouter({ target: "react", autoCodeSplitting: !process.env.VITEST }),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  resolve: {
    tsconfigPaths: true,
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
    // Long-lived chunks: app code changes on every deploy, React and the other
    // dependencies only when upgraded, so returning visitors re-download only the app.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
              priority: 2,
            },
            { name: "vendor", test: /node_modules[\\/]/, priority: 1 },
          ],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    // Unit and component tests only; Playwright runs tests/e2e.
    include: [
      "src/**/*.test.{ts,tsx}",
      "build/**/*.test.ts",
      "tests/fixtures/**/*.test.ts",
    ],
    setupFiles: ["./src/test/setup.ts"],
    // Fake timers fake only these unless a test names others in its own `toFake`: never
    // `setInterval`, since jsdom runs animation frames on a Node interval, and faking it
    // while a frame is pending strands jsdom's frame loop on the fake clock, so no later
    // test in the file can open a Base UI menu or dialog (found in STY-107; review by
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
}))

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
