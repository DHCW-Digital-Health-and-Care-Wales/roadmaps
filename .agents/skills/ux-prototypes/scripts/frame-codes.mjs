// Stamps `<journey><design><screen><device>` screen codes onto every frame
// column (`.ab > .col`) in a UX prototype fragment via jsdom's HTML5 parser.
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

const editor = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../apps/editor",
)
let cachedJsdom
function loadJsdom() {
  cachedJsdom ??= createRequire(path.join(editor, "package.json"))("jsdom")
  return cachedJsdom.JSDOM
}

// Shared with check-page.mjs so both scripts agree on what marks a frame.
export const KNOWN_FRAME_SELECTOR = ".dev, .ph, [data-device]"

// Matches the leading design code assets/review-chrome.js reads from captions.
const DESIGN_CODE = /^([A-Z][0-9]*)(?:\.|:|\s[—–-])\s/
const DEVICE_LETTER = /^[A-Z]$/

export function designCodeOf(title, journeyNum) {
  const code = String(title ?? "")
    .trim()
    .match(DESIGN_CODE)?.[1]
  if (!code) {
    throw new Error(
      `design ${JSON.stringify(title)} in journey ${journeyNum} must start with a design code (e.g. "A. Inline" or "B. Guided")`,
    )
  }
  return code
}

function isKnownFrame(el) {
  return (
    el.classList.contains("dev") ||
    el.classList.contains("ph") ||
    el.hasAttribute("data-device")
  )
}

function isFrameColumn(col) {
  const children = [...col.children]
  const hasLbl = children.some((c) => c.classList.contains("lbl"))
  const hasFrameSibling = children.some((c) => !c.classList.contains("lbl"))
  return (hasLbl && hasFrameSibling) || children.some(isKnownFrame)
}

function deviceCodeOf(frame, context) {
  const explicit = frame.getAttribute("data-device")?.trim().toUpperCase()
  if (explicit !== undefined) {
    if (!DEVICE_LETTER.test(explicit)) {
      throw new Error(
        `invalid data-device ${JSON.stringify(frame.getAttribute("data-device"))} in ${context}; use one uppercase letter (e.g. "T")`,
      )
    }
    return explicit
  }
  if (frame.classList.contains("dev")) return "D"
  if (frame.classList.contains("ph")) return "M"
  throw new Error(
    `unrecognised frame element in ${context}; use .dev, .ph, or set data-device="<A-Z>" on the frame element`,
  )
}

/**
 * Stamps every frame column's `.lbl` with `data-frame-id="<code>"` and a single
 * leading `<code class="fid"><code></code>` badge, replacing any pre-existing
 * `data-frame-id` or direct-child `.fid` badges.
 */
export function stampFrameCodes(html, journeyNum, designCode) {
  const JSDOM = loadJsdom()
  const dom = new JSDOM(`<body>${html}</body>`)
  const doc = dom.window.document

  const artboards = [...doc.querySelectorAll(".ab")].filter(
    (ab) => !ab.parentElement?.closest(".ab"),
  )
  const screenPrefix = /\d$/.test(designCode)
    ? `${journeyNum}${designCode}-`
    : `${journeyNum}${designCode}`

  for (const [abIndex, ab] of artboards.entries()) {
    const screen = abIndex + 1
    const context = `journey ${journeyNum}, design ${designCode}, screen ${screen}`
    const frameCols = [...ab.children].filter(
      (el) => el.classList.contains("col") && isFrameColumn(el),
    )
    const resolved = frameCols.map((col) => {
      const children = [...col.children]
      const lbl = children.find((c) => c.classList.contains("lbl"))
      if (!lbl) {
        throw new Error(`frame column in ${context} is missing a .lbl strip`)
      }
      const frame =
        children.find(isKnownFrame) ??
        children.find((c) => !c.classList.contains("lbl"))
      return { lbl, device: deviceCodeOf(frame, context) }
    })

    const deviceCounts = new Map()
    for (const { device } of resolved) {
      deviceCounts.set(device, (deviceCounts.get(device) ?? 0) + 1)
    }
    const deviceSeen = new Map()
    for (const { lbl, device } of resolved) {
      const count = deviceCounts.get(device)
      const seen = (deviceSeen.get(device) ?? 0) + 1
      deviceSeen.set(device, seen)
      const suffix = count > 1 ? `${device}${seen}` : device
      const code = `${screenPrefix}${screen}${suffix}`
      stampLabel(doc, lbl, code)
    }
  }

  return doc.body.innerHTML
}

function stampLabel(doc, lbl, code) {
  lbl.dataset.frameId = code
  for (const child of [...lbl.children]) {
    if (child.classList.contains("fid")) child.remove()
  }
  while (lbl.firstChild?.nodeType === 3) {
    const trimmed = lbl.firstChild.nodeValue.replace(/^[ \t]+/, "")
    if (trimmed) {
      lbl.firstChild.nodeValue = trimmed
      break
    }
    lbl.firstChild.remove()
  }
  const badge = doc.createElement("code")
  badge.className = "fid"
  badge.textContent = code
  lbl.prepend(badge, " ")
}
