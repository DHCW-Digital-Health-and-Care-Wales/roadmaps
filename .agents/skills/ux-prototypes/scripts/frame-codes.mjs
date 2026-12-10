// Stamps `<journey><design><screen><device>` screen codes onto every frame
// column (`.ab > .col`) in a UX prototype fragment, using jsdom's HTML5 parser
// and node locations so the rest of the fragment's markup stays untouched.
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

const editor = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../apps/editor",
)
const { JSDOM } = createRequire(path.join(editor, "package.json"))("jsdom")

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
  const prefix = "<body>"
  const dom = new JSDOM(`${prefix}${html}</body>`, {
    includeNodeLocations: true,
  })
  const doc = dom.window.document
  const offset = prefix.length

  const artboards = [...doc.querySelectorAll(".ab")].filter(
    (ab) => !ab.parentElement?.closest(".ab"),
  )
  const screenPrefix = /\d$/.test(designCode)
    ? `${journeyNum}${designCode}-`
    : `${journeyNum}${designCode}`

  const edits = []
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
      collectLabelEdits(edits, dom, html, offset, lbl, code)
    }
  }

  edits.sort((a, b) => b.start - a.start || b.end - a.end)
  let out = html
  for (const { start, end, text } of edits) {
    out = out.slice(0, start) + text + out.slice(end)
  }
  return out
}

function collectLabelEdits(edits, dom, html, offset, lbl, code) {
  const loc = dom.nodeLocation(lbl)
  if (!loc?.startTag) return
  const tagEnd = loc.startTag.endOffset - offset
  const existingAttr = loc.startTag.attrs?.["data-frame-id"]
  if (existingAttr) {
    edits.push({
      start: existingAttr.startOffset - offset,
      end: existingAttr.endOffset - offset,
      text: `data-frame-id="${code}"`,
    })
  } else {
    edits.push({
      start: tagEnd - 1,
      end: tagEnd - 1,
      text: ` data-frame-id="${code}"`,
    })
  }

  const badge = `<code class="fid">${code}</code> `
  const oldFids = [...lbl.children]
    .filter((el) => el.classList.contains("fid"))
    .map((el) => dom.nodeLocation(el))
    .filter((elLoc) => elLoc)
    .map((elLoc) => ({
      start: elLoc.startOffset - offset,
      end: elLoc.endOffset - offset,
    }))
    .sort((a, b) => a.start - b.start)

  // Merge any contiguous leading `.fid` badges right after the `.lbl` start tag
  // into one replacement so re-stamping is idempotent and non-overlapping.
  let leadEnd = tagEnd
  let firstNonLeading = 0
  while (firstNonLeading < oldFids.length) {
    const gap = html.slice(leadEnd, oldFids[firstNonLeading].start)
    if (!/^[ \t]*$/.test(gap)) break
    leadEnd = oldFids[firstNonLeading].end
    while (html[leadEnd] === " " || html[leadEnd] === "\t") leadEnd += 1
    firstNonLeading += 1
  }
  edits.push({ start: tagEnd, end: leadEnd, text: badge })

  for (let i = firstNonLeading; i < oldFids.length; i++) {
    let end = oldFids[i].end
    while (html[end] === " " || html[end] === "\t") end += 1
    edits.push({ start: oldFids[i].start, end, text: "" })
  }
}
