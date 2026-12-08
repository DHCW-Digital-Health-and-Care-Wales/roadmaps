/** Flattens a nested i18n catalogue object to `[dotted key, value]` pairs. */
export function catalogueEntries(
  node: object,
  prefix = "",
): [string, unknown][] {
  return Object.entries(node as Record<string, unknown>).flatMap(
    ([key, value]): [string, unknown][] =>
      typeof value === "object" && value !== null
        ? catalogueEntries(value, `${prefix}${key}.`)
        : [[`${prefix}${key}`, value]],
  )
}
