import type { Attachment } from "svelte/attachments"

const openModals = new Set<HTMLElement>()
const hiddenByUs = new Map<Element, string | null>()

const IGNORED_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "TEMPLATE"])
const LIVE_REGION_CANDIDATE_SELECTOR = "[aria-live]"

let bodyObserver: MutationObserver | null = null
let observedDoc: Document | null = null

function isActiveLiveRegion(element: Element): boolean {
  const ariaLive = element.getAttribute("aria-live")?.trim().toLowerCase()
  return ariaLive === "polite" || ariaLive === "assertive"
}

function isExternallyHidden(element: Element, body: HTMLElement): boolean {
  let current: Element | null = element
  while (current && current !== body) {
    if (
      !hiddenByUs.has(current) &&
      current.getAttribute("aria-hidden") === "true"
    ) {
      return true
    }
    current = current.parentElement
  }
  return false
}

function restoreAriaHidden(element: Element, previous: string | null): void {
  if (previous === null) element.removeAttribute("aria-hidden")
  else element.setAttribute("aria-hidden", previous)
}

function restoreAll(): void {
  for (const [element, previous] of hiddenByUs) {
    restoreAriaHidden(element, previous)
  }
  hiddenByUs.clear()
}

function stopObserving(): void {
  bodyObserver?.disconnect()
  bodyObserver = null
  observedDoc = null
}

function hasAncestorHiddenByUs(node: Node, body: HTMLElement): boolean {
  let current: Element | null =
    node instanceof Element ? node : node.parentElement
  while (current && current !== body) {
    if (hiddenByUs.has(current)) return true
    current = current.parentElement
  }
  return false
}

function containsActiveLiveRegion(node: Node): boolean {
  if (!(node instanceof Element)) return false
  if (isActiveLiveRegion(node)) return true
  for (const candidate of node.querySelectorAll(
    LIVE_REGION_CANDIDATE_SELECTOR,
  )) {
    if (isActiveLiveRegion(candidate)) return true
  }
  return false
}

function ensureObserving(doc: Document): void {
  if (bodyObserver && observedDoc === doc) return
  stopObserving()
  observedDoc = doc
  bodyObserver = new MutationObserver((mutations) => {
    if (openModals.size === 0) return
    const body = doc.body
    for (const mutation of mutations) {
      for (const added of mutation.addedNodes) {
        if (
          hasAncestorHiddenByUs(added, body) &&
          containsActiveLiveRegion(added)
        ) {
          syncBackground(doc)
          return
        }
      }
    }
  })
  bodyObserver.observe(doc.body, { childList: true, subtree: true })
}

function syncBackground(doc: Document): void {
  const body = doc.body
  if (openModals.size === 0) {
    stopObserving()
    restoreAll()
    return
  }

  ensureObserving(doc)

  // Keep every open modal and every explicit `[aria-live]` region exposed to assistive
  // technology (WCAG 2.2 SC 4.1.3): walking down from `document.body` hides sibling
  // subtrees (including `<header>` and `<main>`, even when they contain page-local
  // `role="status"` / `role="alert"` elements) without setting `aria-hidden="true"` on
  // `#root` or any ancestor of an app-wide `[aria-live]` announcer.
  const keepVisible = new Set<Element>()
  for (const modal of openModals) {
    if (body.contains(modal)) {
      keepVisible.add(modal)
    }
  }
  for (const candidate of body.querySelectorAll(
    LIVE_REGION_CANDIDATE_SELECTOR,
  )) {
    if (isActiveLiveRegion(candidate) && !isExternallyHidden(candidate, body)) {
      keepVisible.add(candidate)
    }
  }

  const ancestors = new Set<Element>()
  for (const element of keepVisible) {
    let parent = element.parentElement
    while (parent && parent !== body) {
      ancestors.add(parent)
      parent = parent.parentElement
    }
  }

  const toHide = new Set<Element>()
  function collectToHide(parent: Element): void {
    for (const child of Array.from(parent.children)) {
      if (IGNORED_TAGS.has(child.tagName)) continue
      if (keepVisible.has(child)) continue
      if (ancestors.has(child)) {
        collectToHide(child)
        continue
      }
      if (
        !hiddenByUs.has(child) &&
        child.getAttribute("aria-hidden") === "true"
      ) {
        continue
      }
      toHide.add(child)
    }
  }

  collectToHide(body)

  for (const [element, previous] of hiddenByUs) {
    if (toHide.has(element)) continue
    restoreAriaHidden(element, previous)
    hiddenByUs.delete(element)
  }

  for (const element of toHide) {
    if (!hiddenByUs.has(element)) {
      hiddenByUs.set(element, element.getAttribute("aria-hidden"))
    }
    element.setAttribute("aria-hidden", "true")
  }
}

/**
 * Svelte 5 attachment hiding non-modal background subtrees with `aria-hidden="true"`
 * while a modal dialog, alertdialog or sheet is mounted, leaving open modal layers and
 * explicit active `[aria-live]` regions (`polite` / `assertive`) and their ancestors
 * exposed while still hiding `<header>` and `<main>`. Ref-counted across stacked modals
 * and restored cleanly on unmount.
 */
export const hideModalBackground: Attachment<HTMLElement> = (node) => {
  const doc = node.ownerDocument
  openModals.add(node)
  syncBackground(doc)
  return () => {
    openModals.delete(node)
    syncBackground(doc)
  }
}
