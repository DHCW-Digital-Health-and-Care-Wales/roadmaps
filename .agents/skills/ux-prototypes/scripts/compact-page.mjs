#!/usr/bin/env node
// Compacts an assembled UX prototype frames page in place (called by
// assemble.mjs in its single jsdom pass, or standalone over an already-
// assembled HTML file). See assemble.mjs's header comment for the sprite,
// data-image and Prettier-ignore compaction rules.
// Usage: node compact-page.mjs <in.html> <out.html>
import { existsSync, realpathSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { loadJsdom, serializeDocument } from "./jsdom.mjs"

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
const STRUCTURAL_SVG_SELECTOR =
  /:has\(|(?:^|[\s>+~(])use(?![\w-])|:(?:only-child|only-of-type)(?![\w-])/i
const WHITESPACE_SENSITIVE_TAGS = new Set([
  "pre",
  "textarea",
  "script",
  "style",
])
const PRESERVED_WHITE_SPACE = new Set(["pre", "pre-wrap", "break-spaces"])
const PRESERVED_WHITE_SPACE_COLLAPSE = new Set(["preserve", "break-spaces"])

/** A selector list's selectors: split at its own commas, not inside (), [] or quotes. */
export function selectorsOf(list) {
  const selectors = []
  let paren = 0
  let bracket = 0
  let quote = ""
  let from = 0
  for (let i = 0; i < list.length; i += 1) {
    const char = list[i]
    if (quote) {
      if (char === "\\") i += 1
      else if (char === quote) quote = ""
      continue
    }
    if (char === "\\") {
      i += 1
      continue
    }
    if (char === '"' || char === "'") quote = char
    else if (char === "(") paren += 1
    else if (char === ")") paren = Math.max(0, paren - 1)
    else if (char === "[") bracket += 1
    else if (char === "]") bracket = Math.max(0, bracket - 1)
    else if (char === "," && paren === 0 && bracket === 0) {
      selectors.push(list.slice(from, i))
      from = i + 1
    }
  }
  return [...selectors, list.slice(from)]
}

function findMatchingParen(selector, openIndex) {
  let depth = 0
  let bracket = 0
  let quote = ""
  for (let i = openIndex; i < selector.length; i += 1) {
    const char = selector[i]
    if (quote) {
      if (char === "\\") i += 1
      else if (char === quote) quote = ""
      continue
    }
    if (char === "\\") {
      i += 1
      continue
    }
    if (char === '"' || char === "'") quote = char
    else if (char === "[") bracket += 1
    else if (char === "]") bracket = Math.max(0, bracket - 1)
    else if (bracket === 0) {
      if (char === "(") depth += 1
      else if (char === ")") {
        depth -= 1
        if (depth === 0) return i
      }
    }
  }
  return -1
}

/**
 * Neutralises dynamic pseudo-classes (`:hover`, `:focus`, etc.) at every
 * nesting depth so static DOM matching conservatively detects interactive rules:
 * each dynamic pseudo becomes `:is(*)`, and any `:not(...)` containing one
 * becomes `:is(*)` so it errs towards matching.
 */
function neutralizeDynamicPseudos(selector) {
  let out = ""
  let changed = false
  let bracket = 0
  let quote = ""
  for (let i = 0; i < selector.length; i += 1) {
    const char = selector[i]
    if (quote) {
      if (char === "\\" && i + 1 < selector.length) {
        out += char + selector[++i]
      } else {
        if (char === quote) quote = ""
        out += char
      }
      continue
    }
    if (char === "\\" && i + 1 < selector.length) {
      out += char + selector[++i]
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      out += char
      continue
    }
    if (char === "[") {
      bracket += 1
      out += char
      continue
    }
    if (char === "]") {
      bracket = Math.max(0, bracket - 1)
      out += char
      continue
    }
    if (bracket === 0 && char === ":" && selector[i - 1] !== ":") {
      const rest = selector.slice(i)
      const notMatch = rest.match(/^:not\(/i)
      if (notMatch) {
        const open = i + notMatch[0].length - 1
        const close = findMatchingParen(selector, open)
        if (close !== -1) {
          const inner = neutralizeDynamicPseudos(
            selector.slice(open + 1, close),
          )
          if (inner.changed) {
            out += ":is(*)"
            changed = true
          } else {
            out += selector.slice(i, close + 1)
          }
          i = close
          continue
        }
      }
      const dynMatch = rest.match(DYNAMIC_PSEUDO)
      if (dynMatch) {
        out += ":is(*)"
        changed = true
        i += dynMatch[0].length - 1
        continue
      }
    }
    out += char
  }
  return { selector: out, changed }
}

function collectStyleRules(ruleList, out = []) {
  for (const rule of ruleList) {
    if (rule.selectorText && rule.style) out.push(rule)
    // Grouping rules such as `@media` (review-chrome.css) nest style rules under `cssRules`.
    if (rule.cssRules?.length) collectStyleRules(rule.cssRules, out)
  }
  return out
}

function pageStyleRules(doc) {
  const rules = []
  for (const sheet of doc.styleSheets) {
    collectStyleRules(sheet.cssRules, rules)
  }
  return rules
}

function selectorVariants(selectorText) {
  const variants = []
  for (const raw of selectorsOf(selectorText)) {
    const selector = raw.trim()
    if (!selector) continue
    variants.push(selector)
    const neutral = neutralizeDynamicPseudos(selector)
    if (neutral.changed && neutral.selector !== selector) {
      variants.push(neutral.selector)
    }
  }
  return variants
}

/**
 * Shared jsdom rule-matching helper: returns every element in `doc` matched by
 * a page CSS rule whose style passes `stylePredicate` (optionally filtered by
 * `elementFilter`), plus `hasUnsupportedSelector` if jsdom cannot evaluate a
 * selector so callers can fail safe.
 */
function matchRules(doc, rules, stylePredicate, elementFilter) {
  const matched = new Set()
  let hasUnsupportedSelector = false
  for (const rule of rules) {
    if (!stylePredicate(rule.style)) continue
    for (const selector of selectorVariants(rule.selectorText)) {
      let nodes
      try {
        nodes = doc.querySelectorAll(selector)
      } catch {
        hasUnsupportedSelector = true
        continue
      }
      for (const el of nodes) {
        if (!elementFilter || elementFilter(el)) matched.add(el)
      }
    }
  }
  return { matched, hasUnsupportedSelector }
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

function selectorsChanged(doc, selectors, beforeSets) {
  for (const [index, sel] of selectors.entries()) {
    const before = beforeSets[index]
    const after = doc.querySelectorAll(sel)
    if (
      after.length !== before.size ||
      [...after].some((el) => !before.has(el))
    ) {
      return true
    }
  }
  return false
}

function swapChangesSelectors(doc, svgs, selectors, beforeSets) {
  const saved = svgs.map((svg) => ({ svg, children: [...svg.childNodes] }))
  for (const { svg } of saved) {
    const probe = doc.createElementNS(SVG_NS, "use")
    probe.setAttribute("href", "#uxp-probe")
    svg.replaceChildren(probe)
  }
  try {
    return selectorsChanged(doc, selectors, beforeSets)
  } finally {
    for (const { svg, children } of saved) svg.replaceChildren(...children)
  }
}

/**
 * Finds candidate `<svg>` elements for which replacing children with `<use>`
 * changes the match set of any non-`box-sizing` structural CSS selector (such
 * as `.icon:has(path)`, `.pair:has(path)`, `.icon:not(:has(path))`, `svg use`
 * or `:only-child`). Unrelated `:has()` rules settle in one whole-set pass.
 */
function findStructurallyAffectedSvgs(doc, rules, candidates) {
  const selectors = []
  for (const rule of rules) {
    if (!hasNonBoxSizingProperty(rule.style)) continue
    for (const selector of selectorVariants(rule.selectorText)) {
      if (STRUCTURAL_SVG_SELECTOR.test(selector)) selectors.push(selector)
    }
  }
  if (selectors.length === 0 || candidates.length === 0) return new Set()

  const beforeSets = selectors.map((sel) => new Set(doc.querySelectorAll(sel)))
  const allSvgs = candidates.map((c) => c.svg)
  if (!swapChangesSelectors(doc, allSvgs, selectors, beforeSets)) {
    return new Set()
  }

  // First exclude SVGs that individually change a structural selector.
  const affected = new Set()
  for (const svg of allSvgs) {
    if (swapChangesSelectors(doc, [svg], selectors, beforeSets)) {
      affected.add(svg)
    }
  }

  // Re-check the remaining set together for shared-ancestor selectors such as
  // `.pair:has(path)` holding multiple candidate SVGs.
  let remaining = candidates.filter((c) => !affected.has(c.svg))
  if (
    remaining.length === 0 ||
    !swapChangesSelectors(
      doc,
      remaining.map((c) => c.svg),
      selectors,
      beforeSets,
    )
  ) {
    return affected
  }

  const byKey = new Map()
  for (const c of remaining) {
    let list = byKey.get(c.key)
    if (!list) {
      list = []
      byKey.set(c.key, list)
    }
    list.push(c.svg)
  }
  for (const groupSvgs of byKey.values()) {
    if (swapChangesSelectors(doc, groupSvgs, selectors, beforeSets)) {
      for (const svg of groupSvgs) affected.add(svg)
    }
  }

  remaining = candidates.filter((c) => !affected.has(c.svg))
  if (
    remaining.length > 0 &&
    swapChangesSelectors(
      doc,
      remaining.map((c) => c.svg),
      selectors,
      beforeSets,
    )
  ) {
    for (const { svg } of remaining) affected.add(svg)
  }
  return affected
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

  const { matched: blocked, hasUnsupportedSelector } = matchRules(
    doc,
    rules,
    hasNonBoxSizingProperty,
    (el) => el.parentElement?.closest("svg") !== null,
  )
  if (hasUnsupportedSelector) return

  const candidates = []
  for (const svg of svgs) {
    const canonical = canonicalSvgChildren(doc, svg, blocked)
    if (canonical) candidates.push({ svg, ...canonical })
  }
  const structurallyAffected = findStructurallyAffectedSvgs(
    doc,
    rules,
    candidates,
  )

  const groups = new Map()
  for (const { svg, key, holder } of candidates) {
    if (structurallyAffected.has(svg)) continue
    let group = groups.get(key)
    if (!group) {
      group = { holder, svgs: [] }
      groups.set(key, group)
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

function compactMainMarkup(doc, main, wsProtected, skipIndentationStrip) {
  ensurePrettierIgnore(doc, main)
  ensureFigureNewlines(doc, main)
  if (skipIndentationStrip) return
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
  const {
    matched: wsProtected,
    hasUnsupportedSelector: hasUnsupportedWsSelector,
  } = matchRules(doc, rules, preservesWhiteSpace)
  deduplicateInlineSvgs(doc, main, rules)
  deduplicateDataImages(doc, main)
  compactMainMarkup(doc, main, wsProtected, hasUnsupportedWsSelector)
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
