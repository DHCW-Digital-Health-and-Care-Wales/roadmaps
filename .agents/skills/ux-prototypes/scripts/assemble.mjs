#!/usr/bin/env node
// Assembles UX prototype fragments into one self-contained review page.
// Usage: node assemble.mjs <manifest.json> <out.html>
// Each fragment's <style> blocks are scoped to its own design, and the
// manifest's "css" file to every design. They may hold plain rules and comments
// only; an at-rule stops the build, since scoping it would leave an open block
// that swallows every later design's styles.
// Fragments may be plain HTML or design-canvas .dc.html files (read inside <x-dc>).
// Every artboard gets the app's theme tokens, then assets/mock.css, then the
// styles the designs share, then each design's own. In a single jsdom pass the
// assembler stamps each frame column's `.lbl` with its
// `<journey><design><screen><D|M>` screen code and runs compact-page.mjs:
// - Repeated eligible inline <svg> graphics (strict shape allowlist) share one
//   hidden <defs><g id="uxp-svg-<n>"> sprite at the start of <main class="wrap">,
//   keeping viewBox and outer attributes on each <svg>. An <svg> stays inline
//   when any non-box-sizing page CSS rule (including neutralised :hover/:focus
//   variants) matches an interior descendant, matches the generated <use>, or
//   changes a :has() match set; an unevaluable CSS selector fails safe by
//   skipping SVG sharing (or indentation stripping for a white-space rule).
// - Repeated data:image/* <img> src URIs (leaving srcset untouched) move to a
//   \u003c-escaped JSON map hydrated synchronously right after </main>.
// - <main class="wrap"> is guarded with <!-- prettier-ignore -->, <figure>
//   blocks join with \n, and text-node indentation ([ \t]*\n[ \t]* -> \n) is
//   stripped outside <pre>, <textarea>, <script>, <style> and elements with
//   inline or CSS white-space: pre|pre-wrap|break-spaces.
// The page carries the review chrome (assets/review-chrome.*): a bar linking
// every journey and design, and a floating Options panel holding the Zoom.
import { readFile, writeFile, mkdir } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { appTokens } from "./app-tokens.mjs"
import { compactDocument } from "./compact-page.mjs"
import { selectorsOf } from "./css-selectors.mjs"
import { designCodeOf, stampFrameCodesIn } from "./frame-codes.mjs"
import { loadJsdom, serializeDocument } from "./jsdom.mjs"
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
  const designMeta = []
  let n = 0
  for (const [j, journey] of manifest.journeys.entries()) {
    const figures = []
    const seenCodes = new Set()
    for (const design of journey.designs) {
      const designCode = designCodeOf(design.title, j + 1)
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
      scoped.push(scope(css, `#${id}`, `design ${id}`))
      designMeta.push({ id, journeyNum: j + 1, designCode })
      figures.push(
        `<figure id="${id}" data-short="${escapeHtml(designCode)}"><figcaption>${escapeHtml(design.title)}</figcaption><div class="frame">${body}</div></figure>`,
      )
    }
    sections.push(
      `<section id="j${j + 1}"><h2>${j + 1}. ${escapeHtml(journey.title)}</h2><div class="brief">${paragraphs(journey.brief)}</div>\n${figures.join("\n")}\n</section>`,
    )
  }
  const chrome = await reviewChrome()
  const rawHtml = `<!doctype html>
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
  const JSDOM = loadJsdom()
  const dom = new JSDOM(rawHtml)
  const doc = dom.window.document
  const topFigures = [
    ...doc.querySelectorAll("main.wrap > section > figure[id]"),
  ]
  if (topFigures.length !== designMeta.length) {
    throw new Error(
      `expected ${designMeta.length} design figures after HTML parse, found ${topFigures.length}; check fragments for unbalanced tags`,
    )
  }
  for (const [index, meta] of designMeta.entries()) {
    stampFrameCodesIn(topFigures[index], meta.journeyNum, meta.designCode)
  }
  compactDocument(doc)
  return serializeDocument(dom)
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
