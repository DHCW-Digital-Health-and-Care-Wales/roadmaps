#!/usr/bin/env node
// Renders a UX prototype page: screenshots each design, and each of its
// artboards, at 1440px, writes the page's text for reviewers
// (page-text.txt), and fails if the page's script throws as it opens, the page
// scrolls sideways at 375px, a navigation contains no native controls, a
// choice mark sits outside a native control, an element id repeats, a design's
// id is unsafe as a file name, a frames artboard's screen code is missing or
// repeats, a <use> reference is external or unresolved, an <img> fails to
// load, or the review bar does not link every design.
// Usage: node check-page.mjs <page.html-or-url> <shots-dir>
import { existsSync, realpathSync } from "node:fs"
import { mkdir, readdir, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { launchChromium } from "./chromium.mjs"
import { KNOWN_FRAME_SELECTOR } from "./frame-codes.mjs"

const SAFE_DESIGN_ID = /^[A-Za-z][\w-]*$/

const CHOICE_CONTROLS =
  'button, [tabindex]:is([role="radio"], [role="checkbox"]), [aria-hidden="true"]'

/**
 * A frame's outline: its visible text and each control's role and accessible
 * name, then the aria-hidden text it also draws, such as a logo, which the
 * outline leaves out.
 */
async function frameText(locator) {
  const outline = await locator.ariaSnapshot()
  const drawn = await locator.evaluate((root) =>
    [...root.querySelectorAll('[aria-hidden="true"]')]
      .filter(
        (el) =>
          !el.parentElement.closest('[aria-hidden="true"]') &&
          el.checkVisibility(),
      )
      .map((el) => (el.innerText ?? "").replace(/\s+/g, " ").trim())
      .filter(Boolean),
  )
  return drawn.length > 0
    ? `${outline}\n- aria-hidden text drawn: ${drawn.join(" | ")}`
    : outline
}

/** An artboard's frames in page order: each one's caption (its label strip), then its outline. */
async function artboardText(board) {
  const columns = board.locator(":scope > .col")
  const lines = []
  for (let n = 0; n < (await columns.count()); n++) {
    const column = columns.nth(n)
    const caption = await column.locator(":scope > .lbl").evaluateAll((lbls) =>
      lbls.map((lbl) =>
        [...lbl.childNodes]
          .map((node) => node.textContent.replace(/\s+/g, " ").trim())
          .filter(Boolean)
          .join(" "),
      ),
    )
    lines.push(`\n### ${caption.join(" / ")}`)
    const frames = column.locator(":scope > :not(.lbl)")
    for (let f = 0; f < (await frames.count()); f++)
      lines.push(await frameText(frames.nth(f)))
  }
  return lines
}

async function prepareOutputDir(out) {
  await mkdir(out, { recursive: true })
  // An earlier run's images of a design or artboard since cut would be read as the page's.
  for (const file of await readdir(out)) {
    if (/^(d\d+(-ab\d+)?\.png|page-text\.txt)$/.test(file)) {
      await rm(path.join(out, file))
    }
  }
}

async function checkReviewBarLinks(desk, ids) {
  const linked = await desk.$$eval(".review-bar a.review-design", (links) =>
    links.map((a) => a.getAttribute("href").slice(1)),
  )
  const unlinked = ids.filter((id) => !linked.includes(id))
  if (unlinked.length === 0) return []
  return [
    `the review bar does not link ${unlinked.join(", ")}; keep the review chrome the starter and the assembler write`,
  ]
}

async function checkNavigationControls(desk) {
  const emptyNavigation = await desk.$$eval(
    'figure[id] :is(nav, .hdr, [role="navigation"])',
    (navs) =>
      navs
        .filter((nav) => !nav.querySelector("a[href],button"))
        .map((nav) => nav.closest("figure[id]").id),
  )
  if (emptyNavigation.length === 0) return []
  return [
    `navigation without native controls in ${[...new Set(emptyNavigation)].join(", ")}; use links or buttons`,
  ]
}

// Every design shares one document, so a repeated id, within a design or
// across designs, points a label or aria reference at the wrong control.
async function checkDuplicateIds(desk) {
  const duplicateIds = await desk.$$eval("[id]", (els) => {
    const where = new Map()
    for (const el of els) {
      const place = el.closest("figure[id]")?.id ?? "the page"
      where.set(el.id, [...(where.get(el.id) ?? []), place])
    }
    return [...where]
      .filter(([, places]) => places.length > 1)
      .map(([id, places]) => `${id} in ${[...new Set(places)].join(", ")}`)
  })
  if (duplicateIds.length === 0) return []
  return [
    `duplicate element ids: ${duplicateIds.join("; ")}; prefix each id with its design`,
  ]
}

// A .rad or .chk mark must sit in a control reachable by keyboard and screen
// reader, or be aria-hidden.
async function checkInertChoices(desk) {
  const inertChoices = await desk.$$eval(
    "figure[id] :is(.rad, .chk)",
    (marks, controls) =>
      marks
        .filter(
          (mark) =>
            !mark.closest(controls) &&
            !["radio", "checkbox"].includes(
              mark.closest("label")?.control?.type,
            ),
        )
        .map((mark) => mark.closest("figure[id]").id),
    CHOICE_CONTROLS,
  )
  if (inertChoices.length === 0) return []
  return [
    `choice marks outside a native control in ${[...new Set(inertChoices)].join(", ")}; put each in a button with a radio or checkbox role, or aria-hidden a legend's mark`,
  ]
}

// Every frame column (.ab > .col holding a frame beside .lbl, or a
// .dev/.ph/[data-device] frame directly) carries a unique screen code on
// its .lbl and one matching .fid badge. Note columns (only .lbl prose) and
// working-component pages (no .ab artboards) are left alone.
async function findMissingFrameCodes(desk) {
  return desk.evaluate((knownFrameSelector) => {
    const isFrameColumn = (col) =>
      (col.querySelector(":scope > .lbl") !== null &&
        col.querySelector(":scope > :not(.lbl)") !== null) ||
      col.querySelector(`:scope > :is(${knownFrameSelector})`) !== null

    const topArtboards = [
      ...document.querySelectorAll("figure[id] .ab"),
    ].filter((ab) => !ab.parentElement?.closest(".ab"))

    const missing = []
    for (const ab of topArtboards) {
      const figureId = ab.closest("figure[id]")?.id ?? "the page"
      const cols = [...ab.querySelectorAll(":scope > .col")].filter(
        isFrameColumn,
      )
      for (const col of cols) {
        const lbl = col.querySelector(":scope > .lbl")
        const code = lbl?.getAttribute("data-frame-id")?.trim() ?? ""
        const badges = lbl?.querySelectorAll(":scope > .fid")
        if (
          !code ||
          badges?.length !== 1 ||
          badges[0].textContent.trim() !== code
        ) {
          missing.push(figureId)
        }
      }
    }
    return [...new Set(missing)]
  }, KNOWN_FRAME_SELECTOR)
}

async function findDuplicateFrameCodes(desk) {
  return desk.evaluate(() => {
    const seen = new Map()
    for (const el of document.querySelectorAll("[data-frame-id]")) {
      const code = el.getAttribute("data-frame-id")?.trim() ?? ""
      if (!code) continue
      const place = el.closest("figure[id]")?.id ?? "the page"
      seen.set(code, [...(seen.get(code) ?? []), place])
    }
    return [...seen]
      .filter(([, places]) => places.length > 1)
      .map(([code, places]) => `${code} in ${[...new Set(places)].join(", ")}`)
  })
}

async function checkFrameCodes(desk) {
  const missing = await findMissingFrameCodes(desk)
  const duplicates = await findDuplicateFrameCodes(desk)
  const issues = []
  if (missing.length > 0) {
    issues.push(
      `missing or mismatched frame screen codes in ${missing.join(", ")}; assemble frames pages with assemble.mjs so every frame column's .lbl carries data-frame-id and one matching .fid badge`,
    )
  }
  if (duplicates.length > 0) {
    issues.push(
      `duplicate frame screen codes: ${duplicates.join("; ")}; give each design a distinct leading code in its title`,
    )
  }
  return issues
}

// Every SVG <use> must reference a local #id in this document (no dangling
// fragments or external URLs).
async function checkSvgUses(desk) {
  const brokenUses = await desk.$$eval("use", (uses) => {
    const issues = new Map()
    const record = (ref, place) => {
      issues.set(ref, [...(issues.get(ref) ?? []), place])
    }
    for (const use of uses) {
      const place = use.closest("figure[id]")?.id ?? "the page"
      const rawHref = use.getAttribute("href")
      const rawXlink =
        use.getAttribute("xlink:href") ??
        use.getAttributeNS("http://www.w3.org/1999/xlink", "href")
      const refs = [rawHref, rawXlink].filter((value) => value !== null)
      if (refs.length === 0) {
        record("(missing href)", place)
        continue
      }
      for (const raw of refs) {
        const ref = raw.trim()
        if (
          !ref.startsWith("#") ||
          ref.length === 1 ||
          !document.getElementById(ref.slice(1))
        ) {
          record(ref || "(empty href)", place)
        }
      }
    }
    return [...issues].map(
      ([ref, places]) => `${ref} in ${[...new Set(places)].join(", ")}`,
    )
  })
  if (brokenUses.length === 0) return []
  return [
    `broken or external <use> references: ${brokenUses.join("; ")}; every <use> must reference a local #id in this document`,
  ]
}

// Every <img> (visible or hidden) must load at both desktop (1440px) and phone
// (375px) viewports (catching responsive <picture> source failures).
async function checkLoadedImages(desk, phone) {
  const unloadedImageSet = new Set()
  for (const target of [desk, phone]) {
    const targetImages = await target.$$eval("img", (imgs) => {
      const issues = []
      for (const img of imgs) {
        if (img.complete && img.naturalWidth > 0) continue
        const place = img.closest("figure[id]")?.id ?? "the page"
        const label =
          img.getAttribute("alt")?.trim() ||
          img.getAttribute("data-uxp-src") ||
          img.getAttribute("src")?.slice(0, 48) ||
          "(img)"
        issues.push(`${label} in ${place}`)
      }
      return issues
    })
    for (const issue of targetImages) unloadedImageSet.add(issue)
  }
  if (unloadedImageSet.size === 0) return []
  return [
    `images failed to load: ${[...unloadedImageSet].join("; ")}; check every <img> src or data-uxp-src asset`,
  ]
}

async function collectPageFailures(desk, phone, ids, failures) {
  const checks = [
    () => checkReviewBarLinks(desk, ids),
    () => checkNavigationControls(desk),
    () => checkDuplicateIds(desk),
    () => checkInertChoices(desk),
    () => checkFrameCodes(desk),
    () => checkSvgUses(desk),
    () => checkLoadedImages(desk, phone),
  ]
  for (const runCheck of checks) {
    failures.push(...(await runCheck()))
  }
}

async function captureDesigns(desk, ids, out, failures) {
  let captured = 0
  let artboards = 0
  const text = []
  for (const id of ids) {
    // ids become PNG file names under `out`; reject anything that could escape it.
    if (!SAFE_DESIGN_ID.test(id)) {
      failures.push(
        `unsafe design id ${JSON.stringify(id)}; use letters, digits, underscores or hyphens`,
      )
      continue
    }
    const design = desk.locator(`figure[id=${JSON.stringify(id)}]`).first()
    await design.screenshot({ path: path.join(out, `${id}.png`) })
    captured += 1
    const boards = design.locator(".ab")
    const count = await boards.count()
    const [title] = await design.locator("figcaption").allInnerTexts()
    text.push(`# ${id}${title ? `: ${title}` : ""}`)
    for (let n = 0; n < count; n++) {
      const name = `${id}-ab${n + 1}`
      const board = boards.nth(n)
      await board.screenshot({ path: path.join(out, `${name}.png`) })
      text.push(`\n## ${name}`)
      text.push(...(await artboardText(board)))
      artboards += 1
    }
    // A design drawn without artboards, such as a working component.
    if (count === 0) text.push(await frameText(design))
  }
  await writeFile(path.join(out, "page-text.txt"), `${text.join("\n")}\n`)
  return { captured, artboards }
}

async function checkPage(source, out) {
  await prepareOutputDir(out)
  const url = /^https?:\/\//.test(source)
    ? new URL(source).href
    : pathToFileURL(path.resolve(source)).href
  const failures = []
  const browser = await launchChromium()
  let desk
  let phone
  try {
    desk = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    phone = await browser.newPage({ viewport: { width: 375, height: 800 } })
    // Both pages are opened first: a script may throw only at one width, in a
    // branch a phone alone takes.
    const scriptErrors = new Set()
    for (const target of [desk, phone]) {
      target.on("pageerror", (err) => scriptErrors.add(err.message))
      await target.goto(url)
    }
    if (scriptErrors.size > 0) {
      failures.push(
        `the page's script threw as it opened: ${[...scriptErrors].join("; ")}`,
      )
    }
    // Under automation the review chrome sits in the page's flow
    // (assets/review-chrome.js), so it crosses no design in a screenshot.
    const ids = await desk.$$eval("figure[id]", (fs) =>
      fs.filter((f) => !f.parentElement.closest("figure[id]")).map((f) => f.id),
    )
    await collectPageFailures(desk, phone, ids, failures)
    const { captured, artboards } = await captureDesigns(
      desk,
      ids,
      out,
      failures,
    )
    const width = await phone.evaluate(
      () => document.documentElement.scrollWidth,
    )
    const summary = `${captured} designs captured in ${out} (${artboards} artboards; text in page-text.txt); phone scroll width ${width}px`
    if (ids.length === 0 || width > 375) {
      failures.push(
        ids.length === 0
          ? "no designs found"
          : "page scrolls sideways at 375px",
      )
    }
    return { summary, failures }
  } catch (error) {
    // Keep any failures already collected when a later Playwright step throws.
    if (failures.length > 0 && error && typeof error === "object") {
      error.failures = failures
    }
    throw error
  } finally {
    await Promise.allSettled([desk?.close(), phone?.close(), browser.close()])
  }
}

// `.claude/skills` is a symlink: compare real paths.
if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  const [source, out] = process.argv.slice(2)
  if (!source || !out) {
    console.error("usage: node check-page.mjs <page.html-or-url> <shots-dir>")
    process.exit(2)
  }
  try {
    const { summary, failures } = await checkPage(source, out)
    console.log(summary)
    for (const failure of failures) console.error(failure)
    if (failures.length > 0) process.exitCode = 1
  } catch (error) {
    for (const failure of error?.failures ?? []) console.error(failure)
    throw error
  }
}
