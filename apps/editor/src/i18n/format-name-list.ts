import type { TFunction } from "i18next"

/** A name starting with a vowel takes Welsh "ac", not "a", before it. */
const STARTS_WITH_A_VOWEL = /^[aeiouyàáâäèéêëìíîïòóôöùúûüỳýŷÿ]/i

/**
 * People's names as one list in the language of `t`, e.g. "Carys Evans, Rhys Pritchard
 * and Nia Williams", naming at most `max` of them and counting the rest ("… and 2
 * others"). The words joining them come from the catalogues (STY-168 D9), where Welsh
 * writes "a", or "ac" before a vowel; `""` for no names.
 */
export function formatNameList(
  names: readonly string[],
  t: TFunction,
  { max }: { max: number },
): string {
  const [only] = names
  if (names.length <= 1) return only ?? ""
  const separator = t("common.nameList.separator")
  if (names.length > max) {
    return t("common.nameList.others", {
      names: names.slice(0, max).join(separator),
      count: names.length - max,
    })
  }
  const last = names[names.length - 1] ?? ""
  return t(
    STARTS_WITH_A_VOWEL.test(last)
      ? "common.nameList.lastBeforeVowel"
      : "common.nameList.last",
    { names: names.slice(0, -1).join(separator), last },
  )
}
