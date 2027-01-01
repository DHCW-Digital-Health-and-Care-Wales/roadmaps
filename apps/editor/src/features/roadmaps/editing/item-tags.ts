/**
 * The rules of editing an item's tags (STY-037): what adding and renaming keep, and
 * which other tags are offered, the roadmap's own and, in API mode, the tenant's
 * (STY-253). Tags are free text in English, which the tenant's may also be found by their
 * Welsh names (STY-317); pure functions over their names, which the form's Tags field
 * applies.
 */

import { TAG_SEPARATOR } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapTag } from "@/domain/roadmap/roadmap-item"
import { collapseWhiteSpace } from "@/lib/text"

import { searchKey } from "../find-name"

/** A tag the roadmap's other items carry, and how many of them carry it. */
export interface TagInUse {
  /** In the spelling most of them use, or the tenant's (`tenantTagChoices`). */
  readonly tag: string
  readonly count: number
}

/** A tag with its names as a search compares them, worked out once for a list, not per key. */
interface SearchedTag {
  readonly tag: string
  readonly search: string
  /** Its Welsh name, `""` for none. */
  readonly welsh: string
  readonly searchWelsh: string
}

/** The tenant's tags, ready to offer and to spell by. */
export interface TenantTags {
  /** By `keyOf` their English, each in its own spelling, in the order to offer them. */
  readonly byName: ReadonlyMap<string, SearchedTag>
  /** The tags with each Welsh name, by its `keyOf`: more than one may share it. */
  readonly byWelsh: ReadonlyMap<string, readonly string[]>
}

export const NO_TENANT_TAGS: TenantTags = {
  byName: new Map(),
  byWelsh: new Map(),
}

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

/** A tag offered, with its Welsh name where the text typed finds it by that. */
export interface OfferedTag {
  readonly tag: string
  readonly welsh?: string | undefined
}

/** What a Tags field offers for the text typed in it. */
export interface OfferedTags {
  /** Those the roadmap's other items carry. */
  readonly elsewhere: readonly (TagInUse & OfferedTag)[]
  /** The tenant's others, at most `OTHER_TAGS_SHOWN`. */
  readonly others: readonly OfferedTag[]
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
   * so it went (S6). `welsh`: `typed` was taken as `tag`, the one tag with that Welsh name
   * (STY-317 S5). `shared`: `typed` is the Welsh name of more than one tag, so none was
   * chosen (STY-317 D3).
   */
  readonly kind:
    "repeat" | "respelt" | "respeltRename" | "merged" | "welsh" | "shared"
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

const searched = (tag: string, welsh = ""): SearchedTag => ({
  tag,
  search: searchKey(tag),
  welsh,
  searchWelsh: searchKey(welsh),
})

/** The tenant's tags as read (`null`: none kept), ready to offer and to spell by. */
export function indexTenantTags(
  tags: readonly RoadmapTag[] | null,
): TenantTags {
  const byName = new Map<string, SearchedTag>()
  const byWelsh = new Map<string, string[]>()
  for (const { en, cy } of tags ?? []) {
    const key = keyOf(en)
    if (byName.has(key)) continue
    byName.set(key, searched(en, cy))
    if (cy === "") continue
    const sharing = byWelsh.get(keyOf(cy))
    if (sharing) sharing.push(en)
    else byWelsh.set(keyOf(cy), [en])
  }
  return { byName, byWelsh }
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
    inUse: inUse.map(({ tag, count }) => ({
      count,
      ...(tenant.byName.get(keyOf(tag)) ?? searched(tag)),
    })),
    tenant,
    settled,
  }
}

/**
 * How well `query` finds a tag, 0 the best, and its Welsh name where it is found by that;
 * `null` where neither of its names holds it.
 */
function match(
  { search, welsh, searchWelsh }: SearchedTag,
  query: string,
): { rank: 0 | 1 | 2 | 3; welsh?: string } | null {
  // First the tag of that name, then every one of that Welsh name, so that those sharing
  // it are all offered (STY-317 S5, D3).
  if (search === query) return { rank: 0 }
  if (query !== "" && searchWelsh === query) return { rank: 1, welsh }
  const inEnglish = search.includes(query)
  if (!inEnglish && !searchWelsh.includes(query)) return null
  const starts = search.startsWith(query) || searchWelsh.startsWith(query)
  return { rank: starts ? 2 : 3, ...(inEnglish ? {} : { welsh }) }
}

/**
 * What of `choices` to offer an item with `tags` for the text typed. From the tenant's,
 * leaving out those `choices.inUse` holds, the names that start with the text come before
 * those that hold it further in, whatever the capitals or accents (STY-253 D4), in English
 * or Welsh alike, and a whole name before either (STY-317 S4, S5).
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
  const elsewhere = free.flatMap((tag) => {
    const found = match(tag, query)
    return found ? [{ tag: tag.tag, count: tag.count, welsh: found.welsh }] : []
  })
  const byRank: [OfferedTag[], OfferedTag[], OfferedTag[], OfferedTag[]] = [
    [],
    [],
    [],
    [],
  ]
  let anyOther = false
  for (const [key, tag] of choices.tenant.byName) {
    if (passed.has(key)) continue
    anyOther = true
    const found = match(tag, query)
    if (found) byRank[found.rank].push({ tag: tag.tag, welsh: found.welsh })
  }
  const others = byRank.flat()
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

/**
 * The tag `typed` names: one whose English name it is, whatever the capitals, among the
 * item's own `tags`, the tenant's, then `choices.inUse` (S21); else, in API mode, the
 * tenant's one tag with that Welsh name, `welsh`, or none of those that share it,
 * `shared` (STY-317 S5, D3); else a new one, as typed.
 */
function tagNamed(
  typed: string,
  tags: readonly string[],
  choices: TagChoices,
): { tag: string; by: "english" | "welsh" | "shared" } {
  const key = keyOf(typed)
  const tenant = choices.scope === "tenant" ? choices.tenant : NO_TENANT_TAGS
  const english =
    tags.find((tag) => keyOf(tag) === key) ??
    tenant.byName.get(key)?.tag ??
    choices.inUse.find(({ tag }) => keyOf(tag) === key)?.tag
  if (english !== undefined) return { tag: english, by: "english" }
  const [welsh, ...sharing] = tenant.byWelsh.get(key) ?? []
  if (welsh === undefined) return { tag: typed, by: "english" }
  return sharing.length > 0
    ? { tag: typed, by: "shared" }
    : { tag: welsh, by: "welsh" }
}

/** The Welsh names of `notes` for which no tag was chosen, as typed (STY-317 D3). */
export function sharedNames(notes: readonly TagNote[]): string[] {
  return notes.flatMap(({ kind, typed }) => (kind === "shared" ? [typed] : []))
}

/** Whether `name` is no tag's English name and more than one tag's Welsh (STY-317 D3). */
export function sharesWelshName(name: string, choices: TagChoices): boolean {
  return tagNamed(collapseWhiteSpace(name), [], choices).by === "shared"
}

/**
 * `tags` with each tag of `text` added at the end: a comma or a line break ends a tag
 * (S7), a tag the item has, whatever its capitals, is not added again (S4), and a typed
 * tag is the one `choices` have for it (S21, STY-317 S5). A Welsh name more than one tag
 * shares is left out, and noted (STY-317 D3).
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
    const { tag, by } = tagNamed(typed, next, choices)
    if (by === "shared") {
      notes.push({ kind: "shared", typed, tag })
      continue
    }
    const existing = next.find((other) => keyOf(other) === keyOf(tag))
    if (existing !== undefined) {
      notes.push({ kind: "repeat", typed, tag: existing })
      continue
    }
    next.push(tag)
    added.push(tag)
    if (by === "welsh") notes.push({ kind: "welsh", typed, tag })
    else if (tag !== typed) notes.push({ kind: "respelt", typed, tag })
  }
  return { tags: next, added, notes }
}

/**
 * `tags` with the one at `index` renamed to `text` in its place (S6): a comma or a line
 * break in it reads as a space, and a blank or unchanged name keeps the old one. A name
 * the item has, whatever its capitals, drops the renamed tag, leaving that one once; any
 * other is the one `choices` have for it (S21, STY-317 S5), which, for new capitals alone,
 * may be the old one: in API mode that is said too (STY-253 D6).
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
  const others = tags.filter((_, at) => at !== index)
  const { tag, by } = tagNamed(typed, others, choices)
  const notes: TagNote[] =
    by !== "english"
      ? [{ kind: by, typed, tag }]
      : tag === typed
        ? []
        : [{ kind: "respeltRename", typed, tag }]
  if (tag === old) {
    return { tags, notes: choices.scope === "tenant" ? notes : [] }
  }
  const existing = others.find((other) => keyOf(other) === keyOf(tag))
  if (existing !== undefined) {
    return {
      tags: others,
      notes: [{ kind: "merged", typed: old, tag: existing }],
    }
  }
  return {
    tags: tags.map((other, at) => (at === index ? tag : other)),
    notes,
  }
}

/**
 * `tags` with each typed since the field `opened`, before the tenant's tags were read, as
 * the tag that has it for its Welsh name, if one does, dropping one the item then has twice
 * (STY-317 S8). `notes` says which, and is empty where `tags` stay as they are.
 */
export function matchLateTags(
  tags: readonly string[],
  opened: readonly string[],
  choices: TagChoices,
): { tags: readonly string[]; notes: TagNote[] } {
  let next = tags
  const notes: TagNote[] = []
  for (const typed of tags) {
    const { tag, by } = tagNamed(typed, [], choices)
    if (by !== "welsh" || opened.includes(typed)) continue
    const renamed = renameTag(next, next.indexOf(typed), tag, choices)
    next = renamed.tags
    notes.push(
      ...(renamed.notes.length > 0
        ? renamed.notes
        : [{ kind: "welsh" as const, typed, tag }]),
    )
  }
  return { tags: next, notes }
}

/**
 * `tags` with what `draft` holds kept, as confirming the form or shutting the field
 * does: the name still being changed (S15), then the text typed but not yet added (S8),
 * with what was not kept as typed. A Welsh name more than one tag shares stays as typed,
 * and keeps the form open (STY-317 D3).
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
  return {
    tags: [...added.tags, ...sharedNames(added.notes)],
    notes: [...renamed.notes, ...added.notes],
  }
}
