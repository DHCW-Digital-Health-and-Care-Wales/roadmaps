import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import adapterStatic from "@sveltejs/adapter-static"
import type { Adapter } from "@sveltejs/kit"

export interface StaticCspAdapterOptions {
  /** Directory receiving both `index.html` and static assets (`dist`, `dist-api`, …). */
  readonly dir: string
}

const SCRIPT_TAG = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi
const SRC_ATTR = /\bsrc\s*=/i
const INLINE_SCRIPT_OPEN = /<script\b(?![^>]*\bsrc\s*=)/i
const STYLE_TAG = /<style\b/i
const SVELTEKIT_BOOT_SCRIPT =
  /\b(__sveltekit_[a-z0-9_]+)\s*=\s*(\{[\s\S]*?\});[\s\S]*?import\((["'])([^"']+)\3\)[\s\S]*?import\((["'])([^"']+)\5\)/

interface InlineScriptMatch {
  readonly fullMatch: string
  readonly body: string
}

function findInlineScripts(html: string): InlineScriptMatch[] {
  const matches: InlineScriptMatch[] = []
  for (const match of html.matchAll(SCRIPT_TAG)) {
    const [fullMatch, attrs = "", body = ""] = match
    if (!SRC_ATTR.test(attrs)) {
      matches.push({ fullMatch, body })
    }
  }
  return matches
}

/**
 * Rewrites SvelteKit's inline classic boot script into an external ES module that
 * statically imports `start` and `app` and top-level awaits `kit.start(app, element)`.
 * Using static module imports + top-level `await` eliminates the serial dynamic-import
 * waterfall and ensures the initial Svelte tree is mounted before `window`'s `load`
 * event fires, while keeping zero inline scripts under strict CSP (`script-src 'self'`).
 */
function buildBootModule(inlineBody: string, indexPath: string): string {
  const parsed = SVELTEKIT_BOOT_SCRIPT.exec(inlineBody)
  if (!parsed) {
    throw new Error(
      `static-csp-adapter: unrecognised SvelteKit boot script in ${indexPath}`,
    )
  }
  const [, kitGlobal, kitConfig, , startSpec, , appSpec] = parsed
  if (!kitGlobal || !kitConfig || !startSpec || !appSpec) {
    throw new Error(
      `static-csp-adapter: incomplete SvelteKit boot script in ${indexPath}`,
    )
  }
  return [
    `import * as kit from ${JSON.stringify(startSpec)};`,
    `import * as app from ${JSON.stringify(appSpec)};`,
    "",
    `const config = ${kitConfig};`,
    `globalThis.${kitGlobal} = config;`,
    "kit.init(config);",
    "",
    'const element = document.getElementById("root");',
    "if (!element) {",
    '  throw new Error("Missing #root mount element");',
    "}",
    "await kit.start(app, element);",
    "",
  ].join("\n")
}

/**
 * Wraps `@sveltejs/adapter-static` so the built `index.html` holds no inline `<script>`
 * or `<style>` tags and satisfies the API's strict CSP (`script-src 'self'`, STY-118).
 *
 * SvelteKit's hash-router fallback writes one inline classic `<script>` that dynamically
 * imports `start` and `app` and boots the client via `document.currentScript.parentElement`.
 * Extracting it into a hashed external ES module under
 * `assets/immutable/entry/boot.<hash>.js` eliminates every inline script, removes the
 * dynamic-import waterfall and mounts `#root` before `load` fires.
 */
export function staticCspAdapter({ dir }: StaticCspAdapterOptions): Adapter {
  const baseAdapter = adapterStatic({ pages: dir, assets: dir })

  return {
    name: "static-csp-adapter",
    async adapt(builder) {
      await baseAdapter.adapt(builder)

      const indexPath = join(dir, "index.html")
      const html = readFileSync(indexPath, "utf8")
      const inlineScripts = findInlineScripts(html)

      if (inlineScripts.length !== 1) {
        throw new Error(
          `static-csp-adapter: expected exactly 1 inline <script> in ${indexPath}, found ${String(inlineScripts.length)}`,
        )
      }

      const [bootScript] = inlineScripts
      if (!bootScript) {
        throw new Error(
          `static-csp-adapter: missing inline <script> match in ${indexPath}`,
        )
      }

      const bootModule = buildBootModule(bootScript.body, indexPath)
      const hash = createHash("sha256")
        .update(bootModule)
        .digest("hex")
        .slice(0, 8)
      const appDir = builder.config.appDir || "assets"
      const relativeScriptPath = `${appDir}/immutable/entry/boot.${hash}.js`
      mkdirSync(join(dir, appDir, "immutable", "entry"), { recursive: true })
      writeFileSync(join(dir, relativeScriptPath), bootModule, "utf8")

      const base = builder.config.paths.base.replace(/\/+$/, "")
      const externalTag = `<script type="module" src="${base}/${relativeScriptPath}"></script>`
      const rewritten = html.replace(bootScript.fullMatch, () => externalTag)

      if (
        findInlineScripts(rewritten).length > 0 ||
        INLINE_SCRIPT_OPEN.test(rewritten)
      ) {
        throw new Error(
          `static-csp-adapter: inline <script> remained in ${indexPath}`,
        )
      }

      if (STYLE_TAG.test(rewritten)) {
        throw new Error(
          `static-csp-adapter: inline <style> tag found in ${indexPath}`,
        )
      }

      writeFileSync(indexPath, rewritten, "utf8")
    },
  }
}
