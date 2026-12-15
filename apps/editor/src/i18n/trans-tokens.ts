import type { i18n, InterpolationOptions } from "i18next"

import type { Language } from "./languages"

export type TransToken =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "self-closing"; readonly tag: string }
  | { readonly kind: "paired"; readonly tag: string; readonly text: string }

const TRANS_TAG =
  /<([a-zA-Z][a-zA-Z0-9_-]*)\s*\/>|<([a-zA-Z][a-zA-Z0-9_-]*)>([\s\S]*?)<\/\2>/g

/**
 * Interpolates one trusted catalogue text segment (resolving `$t(…)` nesting on the
 * template before substituting `values`, so untrusted values can never trigger nesting,
 * double-interpolation or HTML/tag injection).
 */
export function interpolateTransSegment(
  instance: i18n,
  language: Language,
  segment: string,
  data: Readonly<Record<string, unknown>>,
): string {
  const options: InterpolationOptions = instance.options.interpolation ?? {}
  if (!segment.includes("$t(")) {
    return instance.services.interpolator.interpolate(
      segment,
      data,
      language,
      options,
    )
  }

  // Resolve each `$t(...)` with `skipInterpolation: true`, interpolate its raw template
  // strictly once with its resolved nesting options, and keep it out of the outer
  // interpolation pass so untrusted `data` values are never double-interpolated.
  let nonce = 0
  let marker = `\uE000${String(nonce)}\uE001`
  while (segment.includes(marker)) {
    nonce += 1
    marker = `\uE000${String(nonce)}\uE001`
  }

  const lookup = instance.t.bind(instance) as (
    key: string,
    opts: Record<string, unknown>,
  ) => string
  const resolved: string[] = []
  const nestCallback = ((
    key: string,
    nestedOptions?: Record<string, unknown>,
  ): string => {
    const raw = lookup(key, {
      ...nestedOptions,
      lng: language,
      skipInterpolation: true,
    })
    const interpolated = instance.services.interpolator.interpolate(
      raw,
      nestedOptions ?? data,
      language,
      options,
    )
    const index = resolved.push(interpolated) - 1
    return `${marker}${String(index)}${marker}`
  }) as unknown as (...args: readonly unknown[]) => string

  const nestData: Record<string, unknown> = { ...data, lng: language }
  const marked = instance.services.interpolator.nest(segment, nestCallback, {
    ...options,
    ...nestData,
  })

  return marked
    .split(marker)
    .map((part, index) =>
      index % 2 === 1
        ? (resolved[Number(part)] ?? "")
        : instance.services.interpolator.interpolate(
            part,
            data,
            language,
            options,
          ),
    )
    .join("")
}

/**
 * Splits an uninterpolated catalogue template into plain text, self-closing `<tag />`
 * slots, and paired `<tag>…</tag>` spans, interpolating text segments only after tag
 * boundaries are fixed so untrusted `values` can never inject tags or HTML.
 */
export function tokeniseTransMessage(
  template: string,
  interpolate: (segment: string) => string,
): readonly TransToken[] {
  const tokens: TransToken[] = []
  let cursor = 0

  for (const match of template.matchAll(TRANS_TAG)) {
    const index = match.index
    if (index > cursor) {
      tokens.push({
        kind: "text",
        text: interpolate(template.slice(cursor, index)),
      })
    }
    const selfClosingTag = match[1]
    const pairedTag = match[2]
    const pairedInner = match[3]
    if (selfClosingTag !== undefined) {
      tokens.push({ kind: "self-closing", tag: selfClosingTag })
    } else if (pairedTag !== undefined) {
      tokens.push({
        kind: "paired",
        tag: pairedTag,
        text: interpolate(pairedInner ?? ""),
      })
    }
    cursor = index + match[0].length
  }

  if (cursor < template.length) {
    tokens.push({
      kind: "text",
      text: interpolate(template.slice(cursor)),
    })
  }

  return tokens
}
