/**
 * The rules of editing an item's tags (STY-037): what adding and renaming keep, and
 * which other tags are offered, the roadmap's own and, in API mode, the tenant's
 * (STY-253). Tags are free text in English; pure functions over their names, which the
 * form's Tags field applies.
 */

import { TAG_SEPARATOR } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapTag } from "@/domain/roadmap/roadmap-item"
import { collapseWhiteSpace } from "@/lib/text"

import { searchKey } from "../navigation/narrow-roadmaps"

/** A tag the roadmap's other items carry, and how many of them carry it. */
export interface TagInUse {
  /** In the spelling most of them use, or the tenant's (`tenantTagChoices`). */
  readonly tag: string
  readonly count: number
}

/** A tag with its name as a search compares it, worked out once for a list, not per key. */
interface SearchedTag {
  readonly tag: string
  readonly search: string
}

/** The tenant's tags by `keyOf`, each in its own spelling, in the order to offer them. */
export type TenantTags = ReadonlyMap<string, SearchedTag>

/** What is known of the tenant's tags. */
export interface TenantTagsRead {
  /** Empty until read, or when they can't be. */
  readonly tenant: TenantTags
  /** Whether they are not being read, so there are no more to come. */
  readonly settled: boolean
}

/** The tags a Tags field offers, and takes its spellings from. */
export type TagChoices =
  | {
      /** Google Sheets mode: the roadmap's other items' tags alone. */
      readonly scope: "roadmap"
      readonly inUse: readonly TagInUse[]
    }
  | ({
      /** API mode (STY-253): those, in the tenant's spelling, and the tenant's own. */
      readonly scope: "tenant"
      readonly inUse: readonly (TagInUse & SearchedTag)[]
    } & TenantTagsRead)

/** What a Tags field offers for the text typed in it. */
export interface OfferedTags {
  /** Those the roadmap's other items carry. */
  readonly elsewhere: readonly TagInUse[]
  /** The tenant's others, at most `OTHER_TAGS_SHOWN`. */
  readonly others: readonly string[]
  /** How many more of the tenant's others match. */
  readonly moreOthers: number
  /** Whether to say that none matches: there are some to offer, and none is left. */
  readonly noMatch: boolean
}

/** How many of the tenant's other tags are offered at once (STY-253 D4). */
export const OTHER_TAGS_SHOWN = 10

/** What the field says after a change that did not go as typed. */
export interface TagNote {
  /**
   * `repeat`: `typed` was not added, as the item has `tag` (S4). `respelt` and
   * `respeltRename`: `typed` was added, or a tag renamed to it, as `tag`, the spelling
   * already in use (S21). `merged`: the tag `typed` was renamed to `tag`, which the item has,
   * so it went (S6).
   */
  readonly kind: "repeat" | "respelt" | "respeltRename" | "merged"
  readonly typed: string
  readonly tag: string
}

/** What a Tags field holds that is not yet a tag: confirming or shutting it keeps both. */
export interface TagsDraft {
  /** Text typed in "Add a tag" but not yet added (S8). */
  readonly adding: string
  /** The tag whose name is being changed, with the name as typed so far (S15). */
  readonly renaming: { readonly index: number; readonly name: string } | null
}

export const NO_DRAFT: TagsDraft = { adding: "", renaming: null }

/** Tags that differ only in capitals are one tag (D6, D15). */
const keyOf = (tag: string) => tag.toLocaleLowerCase("en-GB")

/** Whether `text` holds more than the one tag being typed: a comma or a line break (S7). */
export function endsATag(text: string): boolean {
  return TAG_SEPARATOR.test(text)
}

/** `text` as one tag's name: a comma or a line break in it reads as a space (S7). */
export function asOneName(text: string): string {
  return text.split(TAG_SEPARATOR).join(" ")
}

const byName = (a: string, b: string) =>
  a.localeCompare(b, "en", { sensitivity: "base" })

/**
 * The tags carried by items whose tags are `itemTags`, in the roadmap's order: most
 * used first, then alphabetical (D8). Spellings that differ only in capitals are one
 * tag, in the most used spelling, the first met when two are used as often (S21); an
 * item counts once for a tag, however often it repeats it.
 */
export function tagsInUse(
  itemTags: readonly (readonly string[])[],
): TagInUse[] {
  const uses = new Map<
    string,
    { count: number; spellings: Map<string, number> }
  >()
  for (const tags of itemTags) {
    const counted = new Set<string>()
    for (const tag of tags) {
      const key = keyOf(tag)
      if (counted.has(key)) continue
      counted.add(key)
      const use = uses.get(key) ?? {
        count: 0,
        spellings: new Map<string, number>(),
      }
      use.count += 1
      use.spellings.set(tag, (use.spellings.get(tag) ?? 0) + 1)
      uses.set(key, use)
    }
  }
  return [...uses.values()]
    .map(({ count, spellings }) => ({ tag: mostUsed(spellings), count }))
    .sort((a, b) => b.count - a.count || byName(a.tag, b.tag))
}

/** The spelling used most often, the first met among those used as often. */
function mostUsed(spellings: ReadonlyMap<string, number>): string {
  let best = ""
  let most = 0
  for (const [spelling, count] of spellings) {
    if (count > most) {
      best = spelling
      most = count
    }
  }
  return best
}

/**
 * Those of `inUse` an item with `tags` lacks whose name holds `query`, whatever the
 * capitals of either, in `inUse`'s order (S3, S18).
 */
export function offeredTags(
  inUse: readonly TagInUse[],
  tags: readonly string[],
  query: string,
): TagInUse[] {
  const has = new Set(tags.map(keyOf))
  const wanted = keyOf(collapseWhiteSpace(query))
  return inUse.filter(
    ({ tag }) => !has.has(keyOf(tag)) && keyOf(tag).includes(wanted),
  )
}

/** The tenant's tags as read (`null`: none kept), ready to offer and to spell by. */
export function indexTenantTags(
  tags: readonly RoadmapTag[] | null,
): TenantTags {
  const index = new Map<string, SearchedTag>()
  for (const { en } of tags ?? []) {
    const key = keyOf(en)
    if (!index.has(key)) index.set(key, { tag: en, search: searchKey(en) })
  }
  return index
}

/**
 * API mode's choices: `inUse`, each in the tenant's spelling where it has the tag, as a
 * save would keep it, whatever another item's unsaved edit wrote (STY-253 D3).
 */
export function tenantTagChoices(
  inUse: readonly TagInUse[],
  { tenant, settled }: TenantTagsRead,
): TagChoices {
  return {
    scope: "tenant",
    inUse: inUse.map(({ tag, count }) => {
      const listed = tenant.get(keyOf(tag))
      return { count, ...(listed ?? { tag, search: searchKey(tag) }) }
    }),
    tenant,
    settled,
  }
}

/**
 * What of `choices` to offer an item with `tags` for the text typed. From the tenant's,
 * leaving out those `choices.inUse` holds, the names that start with the text come before
 * those that hold it further in, whatever the capitals or accents (STY-253 D4).
 */
export function tagOffers(
  choices: TagChoices,
  tags: readonly string[],
  text: string,
): OfferedTags {
  if (choices.scope === "roadmap") {
    const elsewhere = offeredTags(choices.inUse, tags, text)
    return {
      elsewhere,
      others: [],
      moreOthers: 0,
      noMatch:
        elsewhere.length === 0 &&
        offeredTags(choices.inUse, tags, "").length > 0,
    }
  }
  const query = searchKey(text)
  const passed = new Set(tags.map(keyOf))
  const free = choices.inUse.filter(({ tag }) => !passed.has(keyOf(tag)))
  for (const { tag } of free) passed.add(keyOf(tag))
  const elsewhere = free.filter(({ search }) => search.includes(query))
  const starting: string[] = []
  const holding: string[] = []
  let anyOther = false
  for (const [key, { tag, search }] of choices.tenant) {
    if (passed.has(key)) continue
    anyOther = true
    if (search.startsWith(query)) starting.push(tag)
    else if (search.includes(query)) holding.push(tag)
  }
  const others = [...starting, ...holding]
  return {
    elsewhere,
    others: others.slice(0, OTHER_TAGS_SHOWN),
    moreOthers: Math.max(0, others.length - OTHER_TAGS_SHOWN),
    noMatch:
      choices.settled &&
      elsewhere.length + others.length === 0 &&
      (free.length > 0 || anyOther),
  }
}

/** `typed` in the spelling `choices` have for it (S21), the tenant's first, or as it is. */
function spelt(typed: string, choices: TagChoices): string {
  const key = keyOf(typed)
  const listed =
    choices.scope === "tenant" ? choices.tenant.get(key)?.tag : undefined
  return (
    listed ?? choices.inUse.find(({ tag }) => keyOf(tag) === key)?.tag ?? typed
  )
}

/**
 * `tags` with each tag of `text` added at the end: a comma or a line break ends a tag
 * (S7), a tag the item has, whatever its capitals, is not added again (S4), and a typed
 * tag takes the spelling `choices` have for it (S21).
 */
export function addTags(
  tags: readonly string[],
  text: string,
  choices: TagChoices,
): { tags: string[]; added: string[]; notes: TagNote[] } {
  const next = [...tags]
  const added: string[] = []
  const notes: TagNote[] = []
  for (const typed of text.split(TAG_SEPARATOR).map(collapseWhiteSpace)) {
    if (typed === "") continue
    const tag = spelt(typed, choices)
    const existing = next.find((other) => keyOf(other) === keyOf(tag))
    if (existing !== undefined) {
      notes.push({ kind: "repeat", typed, tag: existing })
      continue
    }
    next.push(tag)
    added.push(tag)
    if (tag !== typed) notes.push({ kind: "respelt", typed, tag })
  }
  return { tags: next, added, notes }
}

/**
 * `tags` with the one at `index` renamed to `text` in its place (S6): a comma or a line
 * break in it reads as a space, and a blank or unchanged name keeps the old one. A name
 * the item has, whatever its capitals, drops the renamed tag, leaving that one once; any
 * other takes the spelling `choices` have for it (S21), which, for new capitals alone, may
 * be the old one: in API mode that is said too (STY-253 D6).
 */
export function renameTag(
  tags: readonly string[],
  index: number,
  text: string,
  choices: TagChoices,
): { tags: readonly string[]; notes: TagNote[] } {
  const old = tags[index]
  const typed = collapseWhiteSpace(asOneName(text))
  // A name left as it was read keeps its white space too.
  if (old === undefined || typed === "" || text.trim() === old) {
    return { tags, notes: [] }
  }
  const tag = spelt(typed, choices)
  const respelt: TagNote[] =
    tag === typed ? [] : [{ kind: "respeltRename", typed, tag }]
  if (tag === old) {
    return { tags, notes: choices.scope === "tenant" ? respelt : [] }
  }
  const existing = tags.find(
    (other, at) => at !== index && keyOf(other) === keyOf(tag),
  )
  if (existing !== undefined) {
    return {
      tags: tags.filter((_, at) => at !== index),
      notes: [{ kind: "merged", typed: old, tag: existing }],
    }
  }
  return {
    tags: tags.map((other, at) => (at === index ? tag : other)),
    notes: respelt,
  }
}

/**
 * `tags` with what `draft` holds kept, as confirming the form or shutting the field
 * does: the name still being changed (S15), then the text typed but not yet added (S8),
 * with what was not kept as typed.
 */
export function settleTags(
  tags: readonly string[],
  { adding, renaming }: TagsDraft,
  choices: TagChoices,
): { tags: readonly string[]; notes: TagNote[] } {
  const renamed = renaming
    ? renameTag(tags, renaming.index, renaming.name, choices)
    : { tags, notes: [] }
  if (collapseWhiteSpace(adding) === "") return renamed
  const added = addTags(renamed.tags, adding, choices)
  return { tags: added.tags, notes: [...renamed.notes, ...added.notes] }
}
