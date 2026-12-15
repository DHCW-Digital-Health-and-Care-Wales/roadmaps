import type { Attachment } from "svelte/attachments"

type InlineStyleValue = string | Record<string, unknown> | null | undefined

interface ParsedDeclaration {
  readonly value: string
  readonly priority: string
}

const VALID_PROPERTY_NAME = /^(?:--[a-zA-Z0-9_-]+|[a-zA-Z-]+)$/
const IMPORTANT_SUFFIX = /\s*!\s*important$/i

function splitImportant(rawValue: string): ParsedDeclaration {
  const trimmed = rawValue.trim()
  if (IMPORTANT_SUFFIX.test(trimmed)) {
    return {
      value: trimmed.replace(IMPORTANT_SUFFIX, "").trim(),
      priority: "important",
    }
  }
  return { value: trimmed, priority: "" }
}

function parseDeclarations(
  styleValue: InlineStyleValue,
): ReadonlyMap<string, ParsedDeclaration> {
  const entries = new Map<string, ParsedDeclaration>()
  if (!styleValue) return entries
  if (typeof styleValue === "string") {
    for (const part of styleValue.split(";")) {
      const colon = part.indexOf(":")
      if (colon === -1) continue
      const property = part.slice(0, colon).trim()
      if (!VALID_PROPERTY_NAME.test(property)) continue
      const parsed = splitImportant(part.slice(colon + 1))
      if (parsed.value) {
        entries.set(property, parsed)
      }
    }
    return entries
  }
  for (const [key, raw] of Object.entries(styleValue)) {
    if (typeof raw !== "string" && typeof raw !== "number") continue
    if (raw === "") continue
    const property = key.startsWith("--")
      ? key
      : key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)
    if (!VALID_PROPERTY_NAME.test(property)) continue
    const parsed = splitImportant(String(raw))
    if (parsed.value) {
      entries.set(property, parsed)
    }
  }
  return entries
}

/**
 * Returns `props` without its `style` entry so spreading onto a DOM element never invokes
 * `setAttribute("style", ...)` (refused by strict CSP `style-src 'self'`, STY-118). Pair
 * with `{@attach cssomStyle(props.style)}` to apply the same declarations via CSSOM.
 */
export function stripStyleProp<T extends Record<string, unknown>>(
  props: T,
): Omit<T, "style"> {
  if (!("style" in props)) return props
  const copy = { ...props }
  delete copy.style
  return copy
}

/**
 * Applies `bits-ui`'s computed style string or record via CSSOM (`style.setProperty`)
 * instead of an HTML `style="..."` attribute, keeping floating menus, tooltips, dialogs
 * and disclosures compliant with strict CSP `style-src 'self'` (ADR-010, STY-118).
 */
export function cssomStyle(styleValue: unknown): Attachment<HTMLElement> {
  const value: InlineStyleValue =
    typeof styleValue === "string" ||
    (typeof styleValue === "object" && styleValue !== null)
      ? (styleValue as InlineStyleValue)
      : undefined
  return (node) => {
    const declarations = parseDeclarations(value)
    for (const [property, { value: propValue, priority }] of declarations) {
      node.style.setProperty(property, propValue, priority)
    }
    return () => {
      for (const property of declarations.keys()) {
        node.style.removeProperty(property)
      }
    }
  }
}
