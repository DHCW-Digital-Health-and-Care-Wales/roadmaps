#!/usr/bin/env node
// Compacts an assembled UX prototype frames page in a single jsdom pass:
// 1. Deduplicates eligible repeated inline <svg> graphics (strict shape
//    allowlist, skipping interiors matched by non-box-sizing page CSS rules)
//    into one hidden <defs><g id="uxp-svg-<n>"> sprite at the start of
//    <main class="wrap">.
// 2. Deduplicates repeated data:image/* <img> src URIs into a \u003c-escaped
//    JSON map hydrated synchronously by a <script> right after </main>.
// 3. Guards <main class="wrap"> with <!-- prettier-ignore --> and strips line
//    indentation in text nodes ([ \t]*\n[ \t]* -> \n) while preserving
//    whitespace-sensitive elements and preserved white-space CSS subtrees.
// Usage: node compact-page.mjs <in.html> <out.html>
import { existsSync, realpathSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

const SVG_NS = "http://www.w3.org/2000/svg"
const ALLOWED_SVG_TAGS = new Set([
  "path",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "rect",
  "g",
])
const FORBIDDEN_SVG_ATTRS = new Set(["id", "xml:id", "class", "style"])
const LOCAL_URL_REF = /url\(\s*['"]?#/i
const DATA_IMAGE_URI = /^data:image\//i
const DYNAMIC_PSEUDO =
  /^:(?:hover|focus-visible|focus-within|focus|active|target)(?![\w-])/i
const WHITESPACE_SENSITIVE_TAGS = new Set([
  "pre",
  "textarea",
  "script",
  "style",
])
const PRESERVED_WHITE_SPACE = new Set(["pre", "pre-wrap", "break-spaces"])
const PRESERVED_WHITE_SPACE_COLLAPSE = new Set(["preserve", "break-spaces"])

const editor = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../apps/editor",
)
let cachedJsdom

export function loadJsdom() {
  cachedJsdom ??= createRequire(path.join(editor, "package.json"))("jsdom")
  return cachedJsdom.JSDOM
}

/**
 * Walks a CSS selector string, passing top-level characters (outside quotes,
 * backslash escapes, `()` and `[]`) to `onTopLevel(char, index)`. Returning a
 * number from `onTopLevel` advances `index` to that position.
 */
function scanSelector(selector, onTopLevel, onPassthrough) {
  let paren = 0
  let bracket = 0
  let quote = ""
  for (let i = 0; i < selector.length; i += 1) {
    const char = selector[i]
    if (quote) {
      if (char === "\\" && i + 1 < selector.length) {
        onPassthrough?.(char + selector[++i])
      } else {
        if (char === quote) quote = ""
        onPassthrough?.(char)
      }
      continue
    }
    if (char === "\\" && i + 1 < selector.length) {
      onPassthrough?.(char + selector[++i])
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      onPassthrough?.(char)
      continue
    }
    if (char === "(") {
      paren += 1
      onPassthrough?.(char)
      continue
    }
    if (char === ")") {
      paren = Math.max(0, paren - 1)
      onPassthrough?.(char)
      continue
    }
    if (char === "[") {
      bracket += 1
      onPassthrough?.(char)
      continue
    }
    if (char === "]") {
      bracket = Math.max(0, bracket - 1)
      onPassthrough?.(char)
      continue
    }
    if (paren === 0 && bracket === 0) {
      const next = onTopLevel(char, i)
      if (next !== undefined) {
        i = next
        continue
      }
    }
    onPassthrough?.(char)
  }
}

/** A selector list's selectors: split at its own commas, not inside (), [] or quotes. */
export function selectorsOf(list) {
  const selectors = []
  let from = 0
  scanSelector(list, (char, i) => {
    if (char === ",") {
      selectors.push(list.slice(from, i))
      from = i + 1
    }
  })
  return [...selectors, list.slice(from)]
}

/**
 * Strips top-level dynamic pseudo-classes (`:hover`, `:focus`, etc.) so static
 * DOM matching conservatively detects rules that would fire interactively.
 */
function stripDynamicPseudos(selector) {
  let out = ""
  scanSelector(
    selector,
    (char, i) => {
      if (char !== ":" || selector[i - 1] === ":") return undefined
      const match = selector.slice(i).match(DYNAMIC_PSEUDO)
      if (!match) return undefined
      if (out === "" || /[\s>+~]$/.test(out)) out += "*"
      return i + match[0].length - 1
    },
    (chunk) => {
      out += chunk
    },
  )
  return out
}

function resolveNestedSelector(selectorText, parentSelector) {
  if (!parentSelector) return selectorText
  const wrapped = `:is(${parentSelector})`
  return selectorsOf(selectorText)
    .map((part) => {
      const trimmed = part.trim()
      return trimmed.includes("&")
        ? trimmed.replaceAll("&", wrapped)
        : `${wrapped} ${trimmed}`
    })
    .join(", ")
}

function collectStyleRules(ruleList, parentSelector = "", out = []) {
  for (const rule of ruleList) {
    let resolved = parentSelector
    if (rule.selectorText && rule.style) {
      resolved = resolveNestedSelector(rule.selectorText, parentSelector)
      out.push({ selectorText: resolved, style: rule.style })
    }
    if (rule.cssRules?.length) {
      collectStyleRules(rule.cssRules, resolved, out)
    }
  }
  return out
}

function pageStyleRules(doc) {
  const rules = []
  for (const sheet of doc.styleSheets) {
    collectStyleRules(sheet.cssRules, "", rules)
  }
  return rules
}

function addSelectorMatches(doc, selector, out, filter) {
  let matched
  try {
    matched = doc.querySelectorAll(selector)
  } catch {
    return
  }
  for (const el of matched) {
    if (!filter || filter(el)) out.add(el)
  }
}

/**
 * Shared jsdom rule-matching helper: returns every element in `doc` matched by
 * a page CSS rule whose style passes `stylePredicate` (optionally filtered by
 * `elementFilter`).
 */
function matchRules(doc, rules, stylePredicate, elementFilter) {
  const matched = new Set()
  for (const rule of rules) {
    if (!stylePredicate(rule.style)) continue
    for (const raw of selectorsOf(rule.selectorText)) {
      const selector = raw.trim()
      if (!selector) continue
      addSelectorMatches(doc, selector, matched, elementFilter)
      const staticSelector = stripDynamicPseudos(selector)
      if (staticSelector && staticSelector !== selector) {
        addSelectorMatches(doc, staticSelector, matched, elementFilter)
      }
    }
  }
  return matched
}

function hasNonBoxSizingProperty(style) {
  for (const prop of style) {
    if (prop !== "box-sizing") return true
  }
  return false
}

function preservesWhiteSpace(style) {
  return (
    PRESERVED_WHITE_SPACE.has(
      style.getPropertyValue("white-space").trim().toLowerCase(),
    ) ||
    PRESERVED_WHITE_SPACE_COLLAPSE.has(
      style.getPropertyValue("white-space-collapse").trim().toLowerCase(),
    )
  )
}

/**
 * Clones an eligible `<svg>`'s descendants into a `<g>` without whitespace-only
 * text nodes, returning `{ key, holder }`, or `null` if ineligible.
 */
function canonicalSvgChildren(doc, svg, blocked) {
  const holder = doc.createElementNS(SVG_NS, "g")
  let elementCount = 0

  const copyChildren = (srcParent, dstParent) => {
    for (const child of srcParent.childNodes) {
      if (child.nodeType === 3) {
        if (/^\s*$/.test(child.nodeValue)) continue
        return false
      }
      if (child.nodeType !== 1) return false
      if (
        child.namespaceURI !== SVG_NS ||
        !ALLOWED_SVG_TAGS.has(child.localName) ||
        blocked.has(child)
      ) {
        return false
      }
      for (const attr of child.attributes) {
        if (
          FORBIDDEN_SVG_ATTRS.has(attr.name.toLowerCase()) ||
          LOCAL_URL_REF.test(attr.value)
        ) {
          return false
        }
      }
      elementCount += 1
      const clone = child.cloneNode(false)
      if (!copyChildren(child, clone)) return false
      dstParent.append(clone)
    }
    return true
  }

  if (!copyChildren(svg, holder) || elementCount === 0) return null
  return { key: holder.innerHTML, holder }
}

function deduplicateInlineSvgs(doc, main, rules) {
  const svgs = [...main.querySelectorAll("svg")].filter(
    (svg) => !svg.parentElement?.closest("svg"),
  )
  if (svgs.length < 2) return

  const blocked = matchRules(
    doc,
    rules,
    hasNonBoxSizingProperty,
    (el) => el.parentElement?.closest("svg") !== null,
  )

  const groups = new Map()
  for (const svg of svgs) {
    const canonical = canonicalSvgChildren(doc, svg, blocked)
    if (!canonical) continue
    let group = groups.get(canonical.key)
    if (!group) {
      group = { holder: canonical.holder, svgs: [] }
      groups.set(canonical.key, group)
    }
    group.svgs.push(svg)
  }

  const existingIds = new Set(
    [...doc.querySelectorAll("[id]")].map((el) => el.id),
  )
  const defs = doc.createElementNS(SVG_NS, "defs")
  let nextNum = 1

  for (const [key, group] of groups) {
    if (group.svgs.length < 2) continue
    let candidate = nextNum
    while (existingIds.has(`uxp-svg-${candidate}`)) candidate += 1
    const id = `uxp-svg-${candidate}`
    const beforeBytes = group.svgs.length * Buffer.byteLength(key, "utf8")
    const afterBytes =
      Buffer.byteLength(`<g id="${id}">${key}</g>`, "utf8") +
      group.svgs.length * Buffer.byteLength(`<use href="#${id}"></use>`, "utf8")
    if (afterBytes >= beforeBytes) continue

    existingIds.add(id)
    nextNum = candidate + 1
    group.holder.setAttribute("id", id)
    defs.append("\n", group.holder)
    for (const svg of group.svgs) {
      const use = doc.createElementNS(SVG_NS, "use")
      use.setAttribute("href", `#${id}`)
      svg.replaceChildren(use)
    }
  }

  if (defs.children.length === 0) return
  defs.append("\n")
  const sprite = doc.createElementNS(SVG_NS, "svg")
  sprite.setAttribute("width", "0")
  sprite.setAttribute("height", "0")
  sprite.setAttribute("style", "position:absolute")
  sprite.setAttribute("aria-hidden", "true")
  sprite.append(defs)
  if (
    main.firstChild?.nodeType === 3 &&
    /^[ \t]*\r?\n/.test(main.firstChild.nodeValue)
  ) {
    main.prepend("\n", sprite)
  } else {
    main.prepend("\n", sprite, "\n")
  }
}

function deduplicateDataImages(doc, main) {
  const usedKeys = new Set(
    [...doc.querySelectorAll("[data-uxp-src]")].map((el) =>
      el.getAttribute("data-uxp-src"),
    ),
  )
  const groups = new Map()
  for (const img of main.querySelectorAll("img[src]")) {
    if (img.hasAttribute("data-uxp-src")) continue
    const src = img.getAttribute("src") ?? ""
    if (!DATA_IMAGE_URI.test(src)) continue
    let list = groups.get(src)
    if (!list) {
      list = []
      groups.set(src, list)
    }
    list.push(img)
  }

  const assets = {}
  let nextNum = 1
  for (const [src, imgs] of groups) {
    if (imgs.length < 2) continue
    while (usedKeys.has(`img-${nextNum}`)) nextNum += 1
    const key = `img-${nextNum++}`
    usedKeys.add(key)
    assets[key] = src
    for (const img of imgs) {
      img.removeAttribute("src")
      img.setAttribute("data-uxp-src", key)
    }
  }

  if (Object.keys(assets).length === 0) return
  const json = JSON.stringify(assets).replace(/</g, "\\u003c")
  const script = doc.createElement("script")
  script.textContent = [
    "",
    ";(() => {",
    `const assets = ${json}`,
    'for (const img of document.querySelectorAll("img[data-uxp-src]")) {',
    'const key = img.getAttribute("data-uxp-src")',
    "if (Object.hasOwn(assets, key)) img.src = assets[key]",
    "}",
    "})()",
    "",
  ].join("\n")
  main.after("\n", script)
}

function isWhitespaceProtected(el, wsProtected) {
  return (
    WHITESPACE_SENSITIVE_TAGS.has(el.localName) ||
    el.getAttribute("xml:space") === "preserve" ||
    wsProtected.has(el) ||
    preservesWhiteSpace(el.style)
  )
}

function ensurePrettierIgnore(doc, main) {
  let prev = main.previousSibling
  while (prev?.nodeType === 3 && /^\s*$/.test(prev.nodeValue)) {
    prev = prev.previousSibling
  }
  if (prev?.nodeType === 8 && prev.nodeValue.trim() === "prettier-ignore") {
    return
  }
  main.before(doc.createComment(" prettier-ignore "), "\n")
}

function ensureFigureNewlines(doc, main) {
  for (const figure of main.querySelectorAll("figure")) {
    const prev = figure.previousSibling
    if (prev?.nodeType === 1 && prev.localName === "figure") {
      figure.before(doc.createTextNode("\n"))
    }
  }
}

function stripIndentation(node, wsProtected) {
  if (node.nodeType === 3) {
    if (node.nodeValue.includes("\n")) {
      node.nodeValue = node.nodeValue.replace(/[ \t]*\r?\n[ \t]*/g, "\n")
    }
    return
  }
  if (node.nodeType !== 1 || isWhitespaceProtected(node, wsProtected)) return
  for (const child of node.childNodes) {
    stripIndentation(child, wsProtected)
  }
}

function compactMainMarkup(doc, main, wsProtected) {
  ensurePrettierIgnore(doc, main)
  ensureFigureNewlines(doc, main)
  for (let cur = main.parentElement; cur; cur = cur.parentElement) {
    if (isWhitespaceProtected(cur, wsProtected)) return
  }
  stripIndentation(main, wsProtected)
}

/** Runs SVG sprite extraction, data-image deduplication and compact formatting in place. */
export function compactDocument(doc) {
  const main = doc.querySelector("main.wrap")
  if (!main) return
  const rules = pageStyleRules(doc)
  // Match whitespace-protected rules before DOM mutations so selectors that
  // depend on SVG children or img[src] see the authored DOM.
  const wsProtected = matchRules(doc, rules, preservesWhiteSpace)
  deduplicateInlineSvgs(doc, main, rules)
  deduplicateDataImages(doc, main)
  compactMainMarkup(doc, main, wsProtected)
}

/** Serializes a jsdom document with lowercase `<!doctype html>` and a trailing newline. */
export function serializeDocument(dom) {
  const output = dom.serialize().replace(/^<!DOCTYPE html>/, "<!doctype html>")
  return output.endsWith("\n") ? output : `${output}\n`
}

function compactHtml(html) {
  const JSDOM = loadJsdom()
  const dom = new JSDOM(html)
  compactDocument(dom.window.document)
  return serializeDocument(dom)
}

// `.claude/skills` is a symlink: compare real paths.
if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  const [input, out] = process.argv.slice(2)
  if (!input || !out) {
    console.error("usage: node compact-page.mjs <in.html> <out.html>")
    process.exit(2)
  }
  try {
    const html = await readFile(input, "utf8")
    const compacted = compactHtml(html)
    await mkdir(path.dirname(out), { recursive: true })
    await writeFile(out, compacted)
    console.log(`wrote ${out}`)
  } catch (err) {
    console.error(err.message)
    process.exitCode = 1
  }
}
