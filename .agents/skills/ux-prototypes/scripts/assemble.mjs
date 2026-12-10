#!/usr/bin/env node
// Assembles UX prototype fragments into one self-contained review page.
// Usage: node assemble.mjs <manifest.json> <out.html>
// Each fragment's <style> blocks are scoped to its own design, and the
// manifest's "css" file to every design. They may hold plain rules and comments
// only; an at-rule stops the build, since scoping it would leave an open block
// that swallows every later design's styles.
// Fragments may be plain HTML or design-canvas .dc.html files (read inside <x-dc>).
// Every artboard gets the app's theme tokens, then assets/mock.css, then the
// styles the designs share, then each design's own, and each `.ab > .col > .lbl`
// is stamped with its `<journey><design><screen><D|M>` screen code. The page
// carries the review chrome (assets/review-chrome.*): a bar linking every
// journey and design, and a floating Options panel holding the Zoom.
import { readFile, writeFile, mkdir } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { appTokens } from "./app-tokens.mjs"
import { reviewChrome } from "./review-chrome.mjs"

const here = path.dirname(fileURLToPath(import.meta.url))
const escapeHtml = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  )
const paragraphs = (text = "") =>
  text
    .split(/\n{2,}/)
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("")

/** A selector list's selectors: split at its own commas, not one inside `:is()` or `:has()`. */
function selectorsOf(list) {
  const selectors = []
  let depth = 0
  let from = 0
  for (const [at, char] of [...list].entries()) {
    if (char === "(") depth += 1
    if (char === ")") depth -= 1
    if (char === "," && depth === 0) {
      selectors.push(list.slice(from, at))
      from = at + 1
    }
  }
  return [...selectors, list.slice(from)]
}

/** `css` with every rule under `prefix`; `owner` names it in a refusal. */
function scope(css, prefix, owner) {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, "")
  if (plain.includes("@"))
    throw new Error(`${owner}: at-rules are not supported in design styles`)
  return plain
    .split("}")
    .filter((rule) => rule.includes("{"))
    .map((rule) => {
      const [selectors, body] = rule.split(/\{(.*)/s)
      const scoped = selectorsOf(selectors)
        .map((s) => s.trim())
        .filter((s) => s && !["body", "html", ":root"].includes(s))
        .map((s) => `${prefix} ${s}`)
        .join(",")
      return scoped ? `${scoped}{${body}}` : ""
    })
    .join("\n")
}

const STYLE = /<style[^>]*>([\s\S]*?)<\/style>/g
// Matches the same leading design code that assets/review-chrome.js reads for bar links.
const DESIGN_CODE = /^([A-Z][0-9]*)(?:\.|:|\s[—–-])\s/
const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
])
const RAW_TEXT_ELEMENTS = new Set(["script", "style", "textarea", "title"])
const CLASS_ATTR = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i
const FRAME_ID_ATTR =
  /\s+data-frame-id\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/gi
const LEADING_FID =
  /^\s*<code\b[^>]*\bclass\s*=\s*(?:"[^"]*\bfid\b[^"]*"|'[^']*\bfid\b[^']*')[^>]*>[\s\S]*?<\/code>\s*/i

function classTokensOf(tag) {
  const m = tag.match(CLASS_ATTR)
  const raw = m ? (m[1] ?? m[2] ?? m[3] ?? "") : ""
  return new Set(raw.trim().split(/\s+/).filter(Boolean))
}

function scanTagEnd(html, start) {
  if (html.startsWith("<!--", start)) {
    const end = html.indexOf("-->", start + 4)
    return { end: end === -1 ? html.length : end + 3, kind: "skip" }
  }
  if (html.startsWith("<!", start) || html.startsWith("<?", start)) {
    const end = html.indexOf(">", start + 2)
    return { end: end === -1 ? html.length : end + 1, kind: "skip" }
  }
  let quote = null
  for (let i = start + 1; i < html.length; i++) {
    const ch = html[i]
    if (quote) {
      if (ch === quote) quote = null
    } else if (ch === '"' || ch === "'") {
      quote = ch
    } else if (ch === ">") {
      return { end: i + 1, kind: "tag" }
    }
  }
  return { end: html.length, kind: "skip" }
}

/**
 * Stamps every `.ab > .col > .lbl` in a design fragment with a unique screen code
 * `<journey><design><screen><D|M>` (e.g. `1A1D`, `2B2M`, `1S1D`) as `data-frame-id`
 * and a leading `<code class="fid">` badge. Replaces any pre-existing code so the
 * assembler stays the single source of truth.
 */
function stampFrameCodes(html, journeyNum, designCode) {
  const stack = []
  const artboards = []
  let currentAb = null
  let currentCol = null
  let i = 0
  while (i < html.length) {
    const lt = html.indexOf("<", i)
    if (lt === -1) break
    const { end, kind } = scanTagEnd(html, lt)
    if (kind === "skip") {
      i = end
      continue
    }
    const tag = html.slice(lt, end)
    const closeMatch = tag.match(/^<\/([A-Za-z][A-Za-z0-9:-]*)/)
    if (closeMatch) {
      const tagName = closeMatch[1].toLowerCase()
      const idx = stack.findLastIndex((entry) => entry === tagName)
      if (idx !== -1) stack.length = idx
      if (currentCol && stack.length <= currentCol.depth) currentCol = null
      if (currentAb && stack.length <= currentAb.depth) currentAb = null
      i = end
      continue
    }
    const openMatch = tag.match(/^<([A-Za-z][A-Za-z0-9:-]*)(?=[\s/>])/)
    if (!openMatch) {
      i = lt + 1
      continue
    }
    const tagName = openMatch[1].toLowerCase()
    const selfClosing = /\/>\s*$/.test(tag) || VOID_ELEMENTS.has(tagName)
    const elDepth = stack.length
    const classes = classTokensOf(tag)
    if (!currentAb && classes.has("ab") && !selfClosing) {
      currentAb = { screen: artboards.length + 1, depth: elDepth, cols: [] }
      artboards.push(currentAb)
    } else if (
      currentAb &&
      !currentCol &&
      elDepth === currentAb.depth + 1 &&
      classes.has("col") &&
      !selfClosing
    ) {
      currentCol = {
        index: currentAb.cols.length + 1,
        depth: elDepth,
        lbl: null,
        viewport: null,
      }
      currentAb.cols.push(currentCol)
    } else if (currentCol && elDepth === currentCol.depth + 1) {
      if (classes.has("lbl") && !currentCol.lbl) {
        currentCol.lbl = { openStart: lt, openEnd: end, openTag: tag }
      } else if (!classes.has("lbl") && currentCol.viewport === null) {
        if (classes.has("dev") || classes.has("dk")) currentCol.viewport = "D"
        else if (classes.has("ph")) currentCol.viewport = "M"
      }
    }
    if (!selfClosing) {
      if (RAW_TEXT_ELEMENTS.has(tagName)) {
        const closeRe = new RegExp(`</${tagName}\\s*>`, "i")
        const rest = html.slice(end)
        const m = closeRe.exec(rest)
        i = m ? end + m.index + m[0].length : html.length
        continue
      }
      stack.push(tagName)
    }
    i = end
  }

  const edits = []
  const screenPrefix = /\d$/.test(designCode)
    ? `${journeyNum}${designCode}-`
    : `${journeyNum}${designCode}`
  for (const ab of artboards) {
    const codedCols = ab.cols.filter((col) => col.lbl)
    const baseCounts = new Map()
    for (const col of codedCols) {
      const base = col.viewport ?? `F${col.index}`
      baseCounts.set(base, (baseCounts.get(base) ?? 0) + 1)
    }
    const baseSeen = new Map()
    for (const col of codedCols) {
      const base = col.viewport ?? `F${col.index}`
      const count = baseCounts.get(base)
      const seen = (baseSeen.get(base) ?? 0) + 1
      baseSeen.set(base, seen)
      const suffix = count > 1 ? `${base}${seen}` : base
      const code = `${screenPrefix}${ab.screen}${suffix}`
      edits.push({ lbl: col.lbl, code })
    }
  }

  let out = html
  for (const { lbl, code } of edits.reverse()) {
    const cleanOpen = lbl.openTag.replace(FRAME_ID_ATTR, "")
    const taggedOpen = cleanOpen.replace(/>$/, ` data-frame-id="${code}">`)
    const after = out.slice(lbl.openEnd)
    const strippedAfter = after.replace(LEADING_FID, "")
    out =
      out.slice(0, lbl.openStart) +
      taggedOpen +
      `<code class="fid">${code}</code> ` +
      strippedAfter
  }
  return out
}

function fragmentParts(source) {
  const dc = source.match(/<x-dc>([\s\S]*)<\/x-dc>/)
  const page = dc ? null : source.match(/<body[^>]*>([\s\S]*)<\/body>/)
  let body = dc ? dc[1] : (page?.[1] ?? source)
  // A complete document keeps its styles in <head>, outside the body taken.
  const head = page
    ? (source.match(/<head[^>]*>([\s\S]*?)<\/head>/)?.[1] ?? "")
    : ""
  const styles = [...head.matchAll(STYLE)].map((m) => m[1])
  body = body
    .replace(STYLE, (_, css) => {
      styles.push(css)
      return ""
    })
    .replace(/<\/?helmet>/g, "")
  return { body: body.trim(), css: styles.join("\n") }
}

async function assemble(manifestPath) {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"))
  const base = path.dirname(manifestPath)
  const mockCss = await readFile(path.join(here, "../assets/mock.css"), "utf8")
  const tokens = await appTokens({
    lightSelector: ".ab",
    darkSelector: ".ab.dark",
  })
  // Under .frame, so a rule for a bare element leaves the page's chrome alone.
  const sharedCss = manifest.css
    ? scope(
        await readFile(path.join(base, manifest.css), "utf8"),
        ".frame",
        `the shared stylesheet ${manifest.css}`,
      )
    : ""
  const scoped = []
  const sections = []
  let n = 0
  for (const [j, journey] of manifest.journeys.entries()) {
    const figures = []
    const seenCodes = new Set()
    for (const design of journey.designs) {
      const designCode = design.title?.trim().match(DESIGN_CODE)?.[1]
      if (!designCode) {
        throw new Error(
          `design ${JSON.stringify(design.title)} in journey ${j + 1} must start with a design code (e.g. "A. Inline" or "S. Selected — …")`,
        )
      }
      if (seenCodes.has(designCode)) {
        throw new Error(
          `duplicate design code ${JSON.stringify(designCode)} in journey ${j + 1}`,
        )
      }
      seenCodes.add(designCode)
      const id = `d${++n}`
      const { body, css } = fragmentParts(
        await readFile(path.join(base, design.file), "utf8"),
      )
      const stamped = stampFrameCodes(body, j + 1, designCode)
      scoped.push(scope(css, `#${id}`, `design ${id}`))
      figures.push(
        `<figure id="${id}"><figcaption>${escapeHtml(design.title)}</figcaption><div class="frame">${stamped}</div></figure>`,
      )
    }
    sections.push(
      `<section id="j${j + 1}"><h2>${j + 1}. ${escapeHtml(journey.title)}</h2><div class="brief">${paragraphs(journey.brief)}</div>${figures.join("")}</section>`,
    )
  }
  const chrome = await reviewChrome()
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(manifest.title)}</title>
<style>
html,body{margin:0;background:#e2e7ee}
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#111827}
/* The page's own chrome, by child path from body, so a design's header, section or brief keeps its own styles. */
body>main.wrap>.intro>h1{margin:0;font-size:22px;line-height:1.3;color:#111827}
body>main.wrap{padding:16px;display:flex;flex-direction:column;gap:40px}
body>main.wrap>.intro,body>main.wrap>section>.brief{max-width:80ch;font-size:14px;line-height:1.5;color:#374151;display:flex;flex-direction:column;gap:6px}
body>main.wrap>.intro>p,body>main.wrap>section>.brief>p{margin:0}
body>main.wrap>section{min-width:0}
body>main.wrap>section>h2{margin:0 0 8px;font-size:22px}
body>main.wrap>section>.brief{margin-bottom:12px}
body>main.wrap>section>figure{margin:0 0 20px}
body>main.wrap>section>figure>figcaption{font-weight:600;font-size:15px;margin:0 0 6px}
/* Each design scrolls inside its own frame; 32px is main.wrap's padding. Zoom fits a 1560px artboard on a laptop. */
body>main.wrap>section>figure>.frame{overflow-x:auto;border-radius:12px;max-width:calc(100vw - 32px)}
body>main.wrap>section>figure>.frame .ab{zoom:var(--z,.8)}
${tokens}
${mockCss}
${sharedCss}
${scoped.join("\n")}
${chrome.css}
</style>
</head>
<body>
<main class="wrap">
<div class="intro"><h1>${escapeHtml(manifest.title)}</h1>${paragraphs(manifest.intro)}<div class="controls"><label>Zoom <select onchange="document.documentElement.style.setProperty('--z',this.value)"><option value="0.5">50%</option><option value="0.65">65%</option><option value="0.8" selected>80%</option><option value="1">100%</option></select></label></div></div>
${sections.join("\n")}
</main>
<script>
${chrome.js}
</script>
</body>
</html>
`
}

const [manifest, out] = process.argv.slice(2)
if (!manifest || !out) {
  console.error("usage: node assemble.mjs <manifest.json> <out.html>")
  process.exit(2)
}
try {
  const page = await assemble(manifest)
  await mkdir(path.dirname(out), { recursive: true })
  await writeFile(out, page)
  console.log(`wrote ${out}`)
} catch (err) {
  console.error(err.message)
  process.exitCode = 1
}
