#!/usr/bin/env node
// Compacts an assembled UX prototype frames page (exports `compactDocument(doc)`
// for assemble.mjs's single jsdom pass, or runs standalone to write a compacted
// copy from `<in.html>` to `<out.html>`). See assemble.mjs's header comment for
// the sprite, data-image and Prettier-ignore compaction rules.
// Usage: node compact-page.mjs <in.html> <out.html>
import { existsSync, realpathSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { selectorVariants } from "./css-selectors.mjs"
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
const HAS_SELECTOR = /:has\(/i
const WHITESPACE_SENSITIVE_TAGS = new Set([
  "pre",
  "textarea",
  "script",
  "style",
])
const PRESERVED_WHITE_SPACE = new Set(["pre", "pre-wrap", "break-spaces"])
const PRESERVED_WHITE_SPACE_COLLAPSE = new Set(["preserve", "break-spaces"])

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

/**
 * Shared jsdom rule-matching helper: returns every element in `doc` matched by
 * a page CSS rule whose style passes `stylePredicate` (optionally filtered by
 * `elementFilter`), every evaluated selector variant, and
 * `hasUnsupportedSelector` if jsdom cannot evaluate a selector so callers can
 * fail safe.
 */
function matchRules(doc, rules, stylePredicate, elementFilter) {
  const matched = new Set()
  const selectors = []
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
      selectors.push(selector)
      for (const el of nodes) {
        if (!elementFilter || elementFilter(el)) matched.add(el)
      }
    }
  }
  return { matched, selectors, hasUnsupportedSelector }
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

function hasSetsChanged(doc, hasSelectors, beforeHasSets) {
  for (const [index, sel] of hasSelectors.entries()) {
    const before = beforeHasSets[index]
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

function isEligibleSvgElement(el, blocked) {
  if (
    el.namespaceURI !== SVG_NS ||
    !ALLOWED_SVG_TAGS.has(el.localName) ||
    blocked.has(el)
  ) {
    return false
  }
  return ![...el.attributes].some(
    (attr) =>
      FORBIDDEN_SVG_ATTRS.has(attr.name.toLowerCase()) ||
      LOCAL_URL_REF.test(attr.value),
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
      if (child.nodeType !== 1 || !isEligibleSvgElement(child, blocked)) {
        return false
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

function savesSpriteBytes(key, id, count) {
  const beforeBytes = count * Buffer.byteLength(key, "utf8")
  const afterBytes =
    Buffer.byteLength(`<g id="${id}">${key}</g>`, "utf8") +
    count * Buffer.byteLength(`<use href="#${id}"></use>`, "utf8")
  return afterBytes < beforeBytes
}

function groupEligibleSvgs(doc, svgs, blocked) {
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
  return groups
}

function nextSpriteId(existingIds, startNum) {
  let candidate = startNum
  while (existingIds.has(`uxp-svg-${candidate}`)) candidate += 1
  return { id: `uxp-svg-${candidate}`, candidate }
}

// Swap greedily and keep each replacement only if no non-box-sizing rule
// starts matching the inserted <use> (e.g. `svg use`, `.icon [href]`,
// `:only-child`) and every `:has()` match set stays unchanged. Because
// swaps accumulate, shared-ancestor selectors like `.pair:has(path)` keep
// whichever icon preserves the match while unrelated icons still share.
function swapGroupSvgs(
  doc,
  svgs,
  id,
  nonBoxSelectors,
  hasSelectors,
  beforeHasSets,
) {
  const swapped = []
  for (const svg of svgs) {
    const original = [...svg.childNodes]
    const use = doc.createElementNS(SVG_NS, "use")
    use.setAttribute("href", `#${id}`)
    svg.replaceChildren(use)
    const matchedUse = nonBoxSelectors.some((sel) => use.matches(sel))
    const changedHas =
      !matchedUse &&
      hasSelectors.length > 0 &&
      hasSetsChanged(doc, hasSelectors, beforeHasSets)
    if (matchedUse || changedHas) {
      svg.replaceChildren(...original)
    } else {
      swapped.push({ svg, original })
    }
  }
  return swapped
}

function insertSpriteDefs(doc, main, defs) {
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

function deduplicateInlineSvgs(doc, main, rules) {
  const svgs = [...main.querySelectorAll("svg")].filter(
    (svg) => !svg.parentElement?.closest("svg"),
  )
  if (svgs.length < 2) return

  const {
    matched: blocked,
    selectors: nonBoxSelectors,
    hasUnsupportedSelector,
  } = matchRules(
    doc,
    rules,
    hasNonBoxSizingProperty,
    (el) => el.parentElement?.closest("svg") !== null,
  )
  if (hasUnsupportedSelector) return

  const groups = groupEligibleSvgs(doc, svgs, blocked)
  const hasSelectors = nonBoxSelectors.filter((sel) => HAS_SELECTOR.test(sel))
  const beforeHasSets = hasSelectors.map(
    (sel) => new Set(doc.querySelectorAll(sel)),
  )
  const existingIds = new Set(
    [...doc.querySelectorAll("[id]")].map((el) => el.id),
  )
  const defs = doc.createElementNS(SVG_NS, "defs")
  let nextNum = 1

  for (const [key, group] of groups) {
    if (group.svgs.length < 2) continue
    const { id, candidate } = nextSpriteId(existingIds, nextNum)
    if (!savesSpriteBytes(key, id, group.svgs.length)) continue

    const swapped = swapGroupSvgs(
      doc,
      group.svgs,
      id,
      nonBoxSelectors,
      hasSelectors,
      beforeHasSets,
    )
    if (swapped.length < 2 || !savesSpriteBytes(key, id, swapped.length)) {
      for (const { svg, original } of swapped) svg.replaceChildren(...original)
      continue
    }

    existingIds.add(id)
    nextNum = candidate + 1
    group.holder.setAttribute("id", id)
    defs.append("\n", group.holder)
  }

  if (defs.children.length > 0) insertSpriteDefs(doc, main, defs)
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
  for (const figure of main.querySelectorAll(":scope > section > figure")) {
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
