import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import adapterStatic from "@sveltejs/adapter-static"
import type { Adapter } from "@sveltejs/kit"

export interface StaticCspAdapterOptions {
  /** Directory receiving both `index.html` and static assets (`dist`, `dist-api`, …). */
  readonly dir: string
}

const SVELTEKIT_BOOT_SCRIPT =
  /\b(__sveltekit_[a-z0-9_]+)\s*=\s*(\{[\s\S]*?\});[\s\S]*?import\((["'])([^"']+)\3\)[\s\S]*?import\((["'])([^"']+)\5\)/

interface ScannedElement {
  readonly start: number
  readonly end: number
  readonly attrs: string
  readonly body: string
  readonly closed: boolean
}

function isAsciiWhitespace(ch: string | undefined): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f"
}

/**
 * Lowercases ASCII letters only so every UTF-16 offset in the returned string matches
 * `input` 1:1 (unlike `String.prototype.toLowerCase()`, which expands characters such as
 * U+0130 `İ` to two code units and shifts subsequent tag indices).
 */
function asciiLower(input: string): string {
  return input.replace(/[A-Z]/g, (ch) => ch.toLowerCase())
}

function isTagNameDelimiter(ch: string | undefined): boolean {
  return ch === ">" || ch === "/" || isAsciiWhitespace(ch)
}

function findTagOpenEnd(html: string, start: number): number {
  let quote: '"' | "'" | null = null
  for (let i = start; i < html.length; i += 1) {
    const ch = html[i]
    if (quote !== null) {
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
    } else if (ch === ">") {
      return i
    }
  }
  return -1
}

function hasSrcAttribute(attrs: string): boolean {
  let i = 0
  while (i < attrs.length) {
    while (
      i < attrs.length &&
      (isAsciiWhitespace(attrs[i]) || attrs[i] === "/")
    ) {
      i += 1
    }
    if (i >= attrs.length) break

    const nameStart = i
    while (
      i < attrs.length &&
      !isAsciiWhitespace(attrs[i]) &&
      attrs[i] !== "=" &&
      attrs[i] !== "/"
    ) {
      i += 1
    }
    const name = asciiLower(attrs.slice(nameStart, i))

    while (i < attrs.length && isAsciiWhitespace(attrs[i])) {
      i += 1
    }

    let hasValue = false
    let value = ""
    if (attrs[i] === "=") {
      hasValue = true
      i += 1
      while (i < attrs.length && isAsciiWhitespace(attrs[i])) {
        i += 1
      }
      const quote = attrs[i]
      if (quote === '"' || quote === "'") {
        i += 1
        const valueStart = i
        while (i < attrs.length && attrs[i] !== quote) {
          i += 1
        }
        value = attrs.slice(valueStart, i)
        if (i < attrs.length) i += 1
      } else {
        const valueStart = i
        while (i < attrs.length && !isAsciiWhitespace(attrs[i])) {
          i += 1
        }
        value = attrs.slice(valueStart, i)
      }
    }

    if (name === "src" && hasValue && value.trim().length > 0) {
      return true
    }
  }
  return false
}

function findClosingTagEnd(
  lower: string,
  closeNeedle: string,
  from: number,
): { readonly closeStart: number; readonly end: number } | null {
  let cursor = from
  while (cursor < lower.length) {
    const closeStart = lower.indexOf(closeNeedle, cursor)
    if (closeStart === -1) return null

    const afterNameIndex = closeStart + closeNeedle.length
    const afterName = lower[afterNameIndex]
    if (afterName !== undefined && !isTagNameDelimiter(afterName)) {
      cursor = afterNameIndex
      continue
    }

    const closeEnd = lower.indexOf(">", afterNameIndex)
    if (closeEnd === -1) return null

    return { closeStart, end: closeEnd + 1 }
  }
  return null
}

/**
 * Scans HTML for `<script>` or `<style>` elements using case-insensitive tag
 * boundaries, quoted opening attributes and HTML5 end tags (such as `</script >`
 * or `</style\t\n>`), recording unclosed elements so callers fail closed.
 */
function scanElements(
  html: string,
  tagName: "script" | "style",
): ScannedElement[] {
  const elements: ScannedElement[] = []
  const lower = asciiLower(html)
  const openNeedle = `<${tagName}`
  const closeNeedle = `</${tagName}`

  let cursor = 0
  while (cursor < lower.length) {
    const start = lower.indexOf(openNeedle, cursor)
    if (start === -1) break

    const afterNameIndex = start + openNeedle.length
    const afterName = lower[afterNameIndex]
    if (afterName !== undefined && !isTagNameDelimiter(afterName)) {
      cursor = afterNameIndex
      continue
    }

    const openEnd = findTagOpenEnd(html, afterNameIndex)
    if (openEnd === -1) {
      elements.push({
        start,
        end: html.length,
        attrs: html.slice(afterNameIndex),
        body: "",
        closed: false,
      })
      break
    }

    const attrs = html.slice(afterNameIndex, openEnd)
    const bodyStart = openEnd + 1
    const closing = findClosingTagEnd(lower, closeNeedle, bodyStart)
    if (!closing) {
      elements.push({
        start,
        end: html.length,
        attrs,
        body: html.slice(bodyStart),
        closed: false,
      })
      break
    }

    elements.push({
      start,
      end: closing.end,
      attrs,
      body: html.slice(bodyStart, closing.closeStart),
      closed: true,
    })
    cursor = closing.end
  }

  return elements
}

function findInlineScripts(html: string): ScannedElement[] {
  return scanElements(html, "script").filter(
    (script) => !hasSrcAttribute(script.attrs),
  )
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
      if (!bootScript.closed) {
        throw new Error(
          `static-csp-adapter: unclosed inline <script> in ${indexPath}`,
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
      const rewritten = `${html.slice(0, bootScript.start)}${externalTag}${html.slice(bootScript.end)}`

      if (
        scanElements(rewritten, "script").some(
          (script) => !script.closed || !hasSrcAttribute(script.attrs),
        )
      ) {
        throw new Error(
          `static-csp-adapter: inline <script> remained in ${indexPath}`,
        )
      }

      if (scanElements(rewritten, "style").length > 0) {
        throw new Error(
          `static-csp-adapter: inline <style> tag found in ${indexPath}`,
        )
      }

      writeFileSync(indexPath, rewritten, "utf8")
    },
  }
}
