import { type ChoiceNames, idsCalled } from "./choice-names"
import {
  type ChoiceKey,
  FILTER_NAMES,
  type FilterKey,
  type FilterName,
  type Filters,
  isChosen,
  without,
} from "./filters"
import { isSearch, withStraightQuotes, wordsIn } from "./search-query"

// Filters typed among a search's words (STY-326), such as `tag:"cyber security" -in:now`.
// Every place that reads what was typed or an address's `q` goes through `readSearch`, so
// that they agree.

/** A filter as typed, and the value nothing has. */
export interface UnknownFilter {
  readonly name: FilterName
  readonly leftOut: boolean
  readonly value: string
}

/** Whether a filter's names are all read, only as they were at the last read, or never read. */
export type NamesRead = "all" | "before" | "never"

/** A typed filter whose choices may not be all there are: some may yet be read. */
interface PendingFilter {
  readonly key: FilterKey
  /** As typed, its quotes closed. */
  readonly whole: string
  /** What it chooses so far, and which of that nothing else did. */
  readonly ids: readonly string[]
  readonly added: readonly string[]
}

/** What was typed, with its filters taken out of its words. */
export interface ReadSearch {
  /** What to look for: a filter that nothing is called is searched for as words (S5). */
  readonly words: string
  /** What is left in the box: the words, and as typed any filter that names nothing. */
  readonly text: string
  /** Those chosen already and those typed. */
  readonly filters: Filters
  /** The typed filters whose value nothing is called, as far as is known for certain. */
  readonly unknown: readonly UnknownFilter[]
  /** Whether one may yet name something in what was never read, so what this finds isn't known. */
  readonly waiting: boolean
  /** Whether every typed filter's names are read, so an address can hold what they chose. */
  readonly allRead: boolean
  /** Those that chose something, as typed: for a link whose page reads them afresh. */
  readonly named: readonly string[]
  /** Those that chose something before all their names are read: see `toAddress`. */
  readonly pending: readonly PendingFilter[]
}

/**
 * A word with a colon in it and its value, in quotes that may be open still; or else a
 * phrase or a word, as `parseSearch` has them, so that no filter is read within a phrase.
 */
const TYPED =
  /(-?)([a-z]+):(?:"([^"]*)("?)|(\S+))|[\p{P}\p{Sm}]*?"[^"]*"?|\S+/giu

const tidied = (text: string) => wordsIn(text.replace(/\s+/gu, " "))

/** A filter as typed, read: `name` and `leftOut` are its key's (`filterOf`). */
interface TypedFilter extends UnknownFilter {
  readonly key: FilterKey
  /** As typed, its quotes closed. */
  readonly whole: string
  /** The same without the filter's name. */
  readonly asWords: string
}

function filterIn(match: RegExpExecArray): TypedFilter | null {
  const [, minus = "", typedName = "", phrase, closing = "", word = ""] = match
  const name = FILTER_NAMES.find((each) => each === typedName.toLowerCase())
  const value = (phrase ?? word).replace(/\s+/gu, " ").trim()
  // One with no value yet is only a word, as is a title with no words.
  if (!name || (name === "title" ? !isSearch(value) : value === "")) return null
  return {
    key: minus === "" ? name : `-${name}`,
    name,
    leftOut: minus !== "",
    value,
    whole: match[0] + (phrase !== undefined && closing === "" ? '"' : ""),
    // A value's own "-" would leave out what was asked for.
    asWords:
      minus +
      (phrase === undefined
        ? value.replace(/^-+/u, "")
        : `"${value}${closing}`),
  }
}

/**
 * Reads what was typed beside the filters already `chosen`. A value is a name in either
 * language, and one that several things share chooses them all (S4). `howRead` is how much
 * of a filter's choices `names` has. While those held are checked again, a value none has is
 * searched for as words, as before, but isn't said to be unknown.
 */
export function readSearch(
  typed: string,
  chosen: Filters,
  names: ChoiceNames,
  howRead: (key: ChoiceKey) => NamesRead,
): ReadSearch {
  let [words, text, from] = ["", "", 0]
  let filters = chosen
  const unknown: UnknownFilter[] = []
  let waiting = false
  let allRead = true
  const named: string[] = []
  const pending: PendingFilter[] = []
  for (const match of withStraightQuotes(typed).matchAll(TYPED)) {
    const filter = filterIn(match)
    if (!filter) continue
    const { key, name, leftOut, value, asWords } = filter
    const between = typed.slice(from, match.index)
    from = match.index + match[0].length
    words += between
    text += between
    const [read, ids]: [NamesRead, string[]] =
      name === "title"
        ? ["all", [value]]
        : [howRead(name), idsCalled(names, name, value)]
    allRead &&= read === "all"
    if (ids.length > 0) {
      const added = ids.filter((id) => !isChosen(filters, key, id))
      filters = { ...filters, [key]: [...(filters[key] ?? []), ...added] }
      named.push(filter.whole)
      if (read !== "all") pending.push({ ...filter, ids, added })
      continue
    }
    words += asWords
    text += typed.slice(match.index, from)
    if (read === "all") unknown.push({ name, leftOut, value })
    else waiting ||= read === "never"
  }
  if (from === 0) {
    const own = wordsIn(typed)
    return {
      words: own,
      text: own,
      filters,
      unknown,
      waiting,
      allRead,
      named,
      pending,
    }
  }
  return {
    words: tidied(words + typed.slice(from)),
    text: tidied(text + typed.slice(from)),
    filters,
    unknown,
    waiting,
    allRead,
    named,
    pending,
  }
}

/**
 * What an address holds of a search `asked` for, once its words are `text` and its filters
 * `filters`. A typed filter that may yet choose more stays as typed, for its other choices to
 * join (S4), unless one it chose has been taken away.
 */
export function toAddress(
  { pending }: ReadSearch,
  text: string,
  filters: Filters,
): { text: string; filters: Filters } {
  const kept = pending.filter(({ key, ids }) =>
    ids.every((id) => isChosen(filters, key, id)),
  )
  return {
    text: wordsIn([...kept.map(({ whole }) => whole), text].join(" ")),
    filters: kept.reduce(
      (rest, { key, added }) =>
        added.reduce((left, id) => without(left, key, id), rest),
      filters,
    ),
  }
}
