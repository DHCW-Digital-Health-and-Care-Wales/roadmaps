import { activeEntries } from "@/domain/roadmap/active-entries"
import { isCalendarDate } from "@/domain/roadmap/calendar-date"
import { detailsOf } from "@/domain/roadmap/item-details"
import { createItemId } from "@/domain/roadmap/item-id"
import type { Category } from "@/domain/roadmap/category"
import {
  categoryConflict,
  type CategoryChangeOutcome,
  type NewCategoryOutcome,
} from "@/domain/roadmap/category-changes"
import type { Family } from "@/domain/roadmap/family"
import {
  familyHeld,
  familyMembers,
  planFamilyChange,
  planNewFamily,
  type FamilyOutcome,
} from "@/domain/roadmap/family-changes"
import { englishNameTaken, sameName } from "@/domain/roadmap/list-entry-name"
import { planListMatch } from "@/domain/roadmap/list-match"
import {
  CONTENT_LANGUAGES,
  type ContentLanguage,
  type LocalisedText,
} from "@/domain/roadmap/localised-text"
import {
  planNewRoadmap,
  settleLostNewRoadmap,
  type NewRoadmapOutcome,
} from "@/domain/roadmap/new-roadmap"
import type { Organisation } from "@/domain/roadmap/organisation"
import {
  abbreviationHolders,
  changedTexts,
  organisationConflict,
  organisationInputOf,
  organisationOf,
  type NewOrganisationOutcome,
  type OrganisationChangeOutcome,
} from "@/domain/roadmap/organisation-changes"
import {
  heldWrites,
  planRoadmapPublish,
  type PublishWrites,
  type RoadmapSnapshot,
} from "@/domain/roadmap/publish-plan"
import {
  findLoadedRow,
  findPublishedStateRow,
  heldPublishedState,
  needsItems,
  planPublishedStateWrite,
  type PublishedStateOutcome,
  type PublishedStateRow,
  type PublishProblem,
} from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  type EditableItemField,
  type EditableRoadmapField,
  type NotListedRefusal,
  organisationIdsOf,
  type RoadmapChoiceField,
  tagsOf,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem, RoadmapTag } from "@/domain/roadmap/roadmap-item"
import { isRoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import type {
  ListEntryUsage,
  RetirementOutcome,
  TenantListsAdminRepository,
} from "@/domain/roadmap/tenant-lists-admin-repository"
import {
  CO_LEAD_VALUE,
  type ContractWrite,
} from "@/domain/roadmap/testing/contract-write"
import { categoriesOf, familiesOf } from "@/domain/roadmap/testing/linked-lists"
import { TEST_ORGANISATIONS } from "@/domain/roadmap/testing/test-organisations"
import type { SyncFault } from "@/domain/roadmap/testing/roadmap-repository-contract"
import { inStep } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { writtenItems } from "@/domain/roadmap/testing/written-items"
import { AppError } from "@/lib/errors"

/** The first language `abbreviation` is taken in among `organisations`, as the API says it. */
function abbreviationTakenIn(
  abbreviation: LocalisedText,
  organisations: readonly Organisation[],
): ContentLanguage | undefined {
  return CONTENT_LANGUAGES.find(
    (language) =>
      abbreviationHolders(abbreviation, language, organisations).length > 0,
  )
}

/** When every entry it retires was retired. */
const RETIRED_AT = "2026-12-01T09:00:00Z"

/**
 * Each roadmap's items by roadmap id, or the `AppError` reading them fails with. A
 * listed roadmap with no entry has no items. Items may repeat an ID, as copied rows do;
 * reads give a repeat no ID, as the Google adapter does.
 */
export type InMemoryRoadmapItems = Readonly<
  Record<string, readonly RoadmapItem[] | AppError>
>

export interface InMemoryRoadmapRepositoryOptions {
  /** How a publish's write goes; defaults to writes that succeed. */
  write?: ContractWrite | undefined
  /** Defaults to the families the roadmaps are linked to; `null`: no family list. */
  families?: readonly Family[] | null | undefined
  /** Defaults to the categories the roadmaps are linked to; `null`: no category list. */
  categories?: readonly Category[] | null | undefined
  /**
   * Defaults to `TEST_ORGANISATIONS`, served in the order given; an `AppError` makes
   * reading the list fail with it.
   */
  organisations?: readonly Organisation[] | AppError | undefined
  /** The tenant's tags, served in the order given. Defaults to `null`: no list of tags. */
  tags?: readonly RoadmapTag[] | null | undefined
  /**
   * What would fail the public site's sync were a roadmap published, by roadmap id
   * (STY-035 S4); a roadmap whose items are an `AppError` has no tab. Without a title
   * column its items can't be read.
   */
  syncFaults?: Readonly<Record<string, readonly SyncFault[]>> | undefined
  /** Nothing usable to start a roadmap from: adding one fails (STY-040 S6). */
  noStartingPoint?: boolean | undefined
  /** Names kept for something else, which no roadmap's short name may take (STY-040 S4). */
  otherNames?: readonly string[] | undefined
  /**
   * Makes a new item's ID (STY-155 S1); defaults to the `Item ID` format, as the Google
   * adapter makes them.
   */
  newItemId?: (() => string) | undefined
  /**
   * Whether it writes families as the API does (STY-274): in both languages, and never
   * `members-changed`. Give it with `listsAdminRepositoryFor`, which puts the page in API
   * mode. It finds conflicts by the English name alone, so script one over a Welsh name.
   * Defaults to Google Sheets mode's way.
   */
  api?: boolean | undefined
}

export interface InMemoryRoadmapRepository extends RoadmapRepository {
  /**
   * A co-lead's change in the data source, which later calls read: `edit` may change
   * the roadmap index's rows, and the items of any roadmap that has some, in place.
   */
  readonly coLead: (
    edit: (
      roadmaps: Roadmap[],
      itemsOf: (roadmapId: string) => RoadmapItem[],
    ) => void,
  ) => void
  /** An admin's retirement of the category or organisation with `id` (STY-271). */
  readonly retire: (id: string) => void
  /**
   * API mode's changes to the same lists, so what one adds or renames the reads give. By
   * its usage, each roadmap's shared draft uses its entries, and so does the published
   * version of one that is published.
   */
  readonly listsAdmin: TenantListsAdminRepository
}

/**
 * A `RoadmapRepository` holding roadmaps and their items in memory (test code only).
 * `source` is the roadmap index's rows: several may share an id, a draft beside its
 * live roadmap, and the list keeps one per id, as ADR-009 does. Pass an `AppError`
 * instead of roadmaps to make every call fail with it. A publish
 * changes what later calls read, by the same rules as the Google adapter (ADR-012). It
 * serves `TEST_ORGANISATIONS`; a hand-made double needs `listOrganisations` too, as a
 * roadmap's items show only once the list is read, so a bare `vi.fn()` leaves the page
 * loading.
 */
export function createInMemoryRoadmapRepository(
  source: readonly Roadmap[] | AppError = [],
  items: InMemoryRoadmapItems = {},
  {
    write,
    families = source instanceof AppError ? [] : familiesOf(source),
    categories = source instanceof AppError ? [] : categoriesOf(source),
    organisations = TEST_ORGANISATIONS,
    tags = null,
    syncFaults = {},
    noStartingPoint = false,
    otherNames = [],
    newItemId = createItemId,
    api = false,
  }: InMemoryRoadmapRepositoryOptions = {},
): InMemoryRoadmapRepository {
  const roadmaps =
    source instanceof AppError
      ? source
      : // Each row cloned apart: a test may pass one roadmap twice, as a copied row.
        source.map((row) => structuredClone(row))
  const lists = {
    families: cloneList(families),
    categories: cloneList(categories),
    organisations:
      organisations instanceof AppError
        ? organisations
        : organisations.map((each) => structuredClone(each)),
  }
  const held = new Map(
    Object.entries(items).map(([id, value]) => [
      id,
      // Each item cloned apart: a test may pass one item twice, as a copied row.
      value instanceof AppError
        ? value
        : value.map((item) => structuredClone(item)),
    ]),
  )
  let rereadFails = false
  /**
   * A row's published state as written, where it isn't `Yes` or `No` by `published`:
   * a co-lead's text over it (D9).
   */
  const writtenOver = new WeakMap<Roadmap, null>()

  /** Reads the roadmaps after a tick, as a real data source would, honouring `signal`. */
  const respond = <T>(
    signal: AbortSignal | undefined,
    read: (roadmaps: Roadmap[]) => T,
  ) =>
    Promise.resolve().then(() => {
      signal?.throwIfAborted()
      if (roadmaps instanceof AppError) throw roadmaps
      return read(roadmaps)
    })

  /**
   * The roadmap's items as stored (a repeated ID kept), or throws as a read does. A
   * roadmap given none holds an empty list from then on, which a publish may add to.
   */
  const storedItems = (roadmapId: string): RoadmapItem[] => {
    const stored = held.get(roadmapId) ?? []
    if (stored instanceof AppError) throw stored
    if (syncFaults[roadmapId]?.includes("no-title-column")) {
      throw new AppError("invalid-data", { message: "No Title column" })
    }
    held.set(roadmapId, stored)
    return stored
  }

  /** As the Google adapter's `snapshotOf` reads rows; the shared contract holds both. */
  const snapshotOf = (roadmap: Roadmap | undefined): RoadmapSnapshot | null => {
    if (roadmap === undefined) return null
    const stored = storedItems(roadmap.id)
    const read = readItems(stored)
    return {
      roadmap,
      items: read,
      repeatedIds: new Set(
        stored.flatMap(({ id }, i) =>
          id !== null && read[i]?.id === null ? [id] : [],
        ),
      ),
      takenIds: new Set(stored.flatMap(({ id }) => (id === null ? [] : [id]))),
      missingLists: new Set([
        ...(lists.families === null ? (["familyId"] as const) : []),
        ...(lists.categories === null ? (["categoryId"] as const) : []),
      ]),
      organisationIds: new Set(
        lists.organisations instanceof AppError
          ? []
          : lists.organisations.map(({ id }) => id),
      ),
    }
  }

  /** As the Google adapter copies a chosen family or category from its list (ADR-013). */
  const listed = <T extends { id: string }>(
    list: readonly T[] | null,
    id: string,
  ): T | null => {
    if (id === "") return null
    const found = list?.find((each) => each.id === id)
    if (found === undefined) throw new AppError("invalid-data")
    return found
  }

  const apply = (roadmap: Roadmap, writes: PublishWrites) => {
    const stored = storedItems(roadmap.id)
    // Each resolved first, so an unlisted choice fails the publish before anything is written.
    const setters = writes.roadmap.map(({ field, value }) => {
      if (field === "familyId") {
        const family = listed(lists.families, value)
        return () => {
          setFamily(roadmap, family)
        }
      }
      if (field === "categoryId") {
        const category = listed(lists.categories, value)
        return () => {
          setCategory(roadmap, category)
        }
      }
      return () => {
        setRoadmapText(roadmap, field, value)
      }
    })
    for (const set of setters) set()
    for (const { index, field, value } of writes.items) {
      const item = stored[index]
      if (item) setItemValue(item, field, value)
    }
    for (const { index, id } of writes.ids) {
      const item = stored[index]
      if (item) item.id = id
    }
    // Moved, added and removed where the Google adapter moves, inserts, appends and
    // deletes rows (STY-051, STY-050, STY-045, STY-070).
    const written = writtenItems(stored, writes, ({ id, fields }) => {
      const item = createTestRoadmapItem("", { id, placement: null })
      for (const { field, value } of fields) setItemValue(item, field, value)
      return item
    })
    stored.splice(0, stored.length, ...written)
  }

  /** A row as `findPublishedStateRow` reads it. */
  const stateRow = (roadmap: Roadmap): PublishedStateRow => ({
    roadmap,
    written: writtenOver.has(roadmap) ? null : roadmap.published,
  })

  /** As the Google adapter finds what the public site's sync would fail on (S4). */
  const problemsOf = (roadmap: Roadmap): PublishProblem[] => {
    const location = roadmap.id
    if (held.get(roadmap.id) instanceof AppError) {
      return [{ code: "items-missing", location }]
    }
    const faults = syncFaults[roadmap.id] ?? []
    return [
      ...(faults.includes("no-title-column")
        ? [{ code: "items-field-missing", location, field: "title" } as const]
        : []),
      ...(faults.includes("no-horizon-column")
        ? [
            {
              code: "items-field-missing",
              location,
              field: "placement",
            } as const,
          ]
        : []),
      ...(faults.includes("short-colour")
        ? [
            {
              code: "short-colour",
              colour: shortColour(roadmap.copied.colour),
            } as const,
          ]
        : []),
    ]
  }

  /** A co-lead's change to the first value written, after the write landed. */
  const overwriteFirst = (roadmap: Roadmap, writes: PublishWrites) => {
    const [first] = writes.roadmap
    if (first !== undefined) {
      if (first.field === "familyId" || first.field === "categoryId") {
        roadmap[first.field] = CO_LEAD_VALUE
      } else {
        setRoadmapText(roadmap, first.field, CO_LEAD_VALUE)
      }
      return
    }
    const [firstItem] = writes.items
    // By the ID it holds once written: its place may have changed with a move.
    const item = storedItems(roadmap.id).find(({ id }) => id === firstItem?.id)
    if (!firstItem || !item) return
    if (firstItem.field === "organisationIds") {
      // As the Google adapter reads a cell a co-lead typed over: one it doesn't know.
      item.organisationIds = []
      item.unknownOrganisations = [CO_LEAD_VALUE]
    } else {
      setItemValue(item, firstItem.field, CO_LEAD_VALUE)
    }
  }

  /**
   * Writes a family change as a `batchUpdate` would, by `write`: a lost write the re-read
   * finds is saved, one it doesn't throws `network`, and one whose re-read fails is
   * unconfirmed.
   */
  const writeFamily = (family: Family, apply: () => void): FamilyOutcome => {
    if (write !== undefined && "fails" in write) throw new AppError(write.fails)
    if (write?.lost !== "not-applied") apply()
    if (write === undefined) return { status: "saved", family }
    if (write.lost === "reread-fails") rereadFails = true
    if (rereadFails) return { status: "unconfirmed" }
    if (!familyHeld(family, lists.families)) throw new AppError("network")
    return { status: "saved", family }
  }

  /** The family list, or `invalid-data` without one, as the Google adapter refuses. */
  const familyList = (): Family[] => {
    if (lists.families === null) {
      throw new AppError("invalid-data", { message: "No family list" })
    }
    return lists.families
  }

  /**
   * Settles a write under the configured fault injection: throws on `fails`, applies
   * unless `not-applied`, runs `overwrite` on `partly-applied`, and reads back to return
   * `status` (`all`), `unconfirmed` (`some` or `reread-fails`), or throw `network` (`none`).
   */
  const settleWrite = <S extends "published" | "set">(
    status: S,
    steps: {
      apply: () => void
      overwrite: () => void
      readBack: () => "all" | "none" | "some"
    },
  ): { status: S | "unconfirmed" } => {
    if (write !== undefined && "fails" in write) throw new AppError(write.fails)
    if (write?.lost !== "not-applied") steps.apply()
    if (write === undefined) return { status }
    if (write.lost === "partly-applied") steps.overwrite()
    if (write.lost === "reread-fails") {
      rereadFails = true
      return { status: "unconfirmed" }
    }
    const result = steps.readBack()
    if (result === "none") throw new AppError("network")
    return { status: result === "all" ? status : "unconfirmed" }
  }

  /** The category list, which API mode always has. */
  const categoryList = (): Category[] => {
    if (lists.categories === null) throw new AppError("unknown")
    return lists.categories
  }

  const organisationList = (): Organisation[] => {
    if (lists.organisations instanceof AppError) throw lists.organisations
    return lists.organisations
  }

  const usageOf = (uses: (roadmap: Roadmap) => boolean) =>
    respond(undefined, (list): ListEntryUsage => {
      const using = list.filter(uses)
      return {
        draftRoadmapIds: using.map(({ itemsLocation }) => itemsLocation),
        publishedRoadmapIds: using
          .filter(({ published }) => published)
          .map(({ itemsLocation }) => itemsLocation),
      }
    })

  /** Retires or reinstates the entry of `entries` with `id`, or leaves it as it is already. */
  const moveEntry = <Entry extends Category | Organisation>(
    entries: () => readonly Entry[],
    id: string,
    action: "retire" | "reinstate",
  ) =>
    respond(undefined, (): RetirementOutcome<Entry> => {
      const entry = entries().find((each) => each.id === id)
      if (!entry) return { status: "not-found" }
      entry.retiredAt =
        action === "retire" ? (entry.retiredAt ?? RETIRED_AT) : null
      return { status: "saved", entry: structuredClone(entry) }
    })

  const listsAdmin: TenantListsAdminRepository = {
    getFamilyUsage: (id) => usageOf(({ familyId }) => familyId === id),
    getCategoryUsage: (id) => usageOf(({ categoryId }) => categoryId === id),
    addCategory: (name) =>
      respond(undefined, (): NewCategoryOutcome => {
        const categories = categoryList()
        if (englishNameTaken(name.en, categories)) {
          return { status: "name-taken" }
        }
        const category = {
          id: createItemId(),
          name: { ...name },
          retiredAt: null,
        }
        categories.push(category)
        return { status: "saved", category: structuredClone(category) }
      }),
    changeCategory: (edit) =>
      respond(undefined, (list): CategoryChangeOutcome => {
        const { category: base, name } = edit
        const categories = categoryList()
        const category = activeEntries(categories).find(
          ({ id }) => id === base.id,
        )
        if (!category) return { status: "category-not-found" }
        const { name: current } = category
        if (!sameName(current, base.name) && !sameName(current, name)) {
          return {
            status: "refused",
            conflict: categoryConflict(edit, { ...current }),
          }
        }
        if (englishNameTaken(name.en, categories, base.id)) {
          return { status: "name-taken" }
        }
        category.name = { ...name }
        for (const roadmap of list) {
          if (roadmap.categoryId === base.id) setCategory(roadmap, category)
        }
        return { status: "saved", category: structuredClone(category) }
      }),
    retireCategory: (id) => moveEntry(categoryList, id, "retire"),
    reinstateCategory: (id) => moveEntry(categoryList, id, "reinstate"),
    addOrganisation: (input) =>
      respond(undefined, (): NewOrganisationOutcome => {
        const listed = organisationList()
        if (englishNameTaken(input.name.en, listed)) {
          return { status: "name-taken" }
        }
        const language = abbreviationTakenIn(input.abbreviation, listed)
        if (language) return { status: "abbreviation-taken", language }
        const organisation = organisationOf(createItemId(), input)
        listed.push(structuredClone(organisation))
        return { status: "saved", organisation }
      }),
    getOrganisationUsage: (id) =>
      respond(undefined, (list): ListEntryUsage => {
        const using = list.flatMap((roadmap) => {
          const count = storedItems(roadmap.id).filter(({ organisationIds }) =>
            organisationIds.includes(id),
          ).length
          return count > 0 ? [{ roadmap, count }] : []
        })
        const published = using.filter(({ roadmap }) => roadmap.published)
        const idsOf = (found: typeof using) =>
          found.map(({ roadmap }) => roadmap.itemsLocation)
        const itemsOf = (found: typeof using) =>
          found.reduce((total, { count }) => total + count, 0)
        return {
          draftRoadmapIds: idsOf(using),
          publishedRoadmapIds: idsOf(published),
          itemCounts: { drafts: itemsOf(using), published: itemsOf(published) },
        }
      }),
    changeOrganisation: (edit) =>
      respond(undefined, (): OrganisationChangeOutcome => {
        const { organisation: base, input } = edit
        const listed = organisationList()
        const organisation = activeEntries(listed).find(
          ({ id }) => id === base.id,
        )
        if (!organisation) return { status: "organisation-not-found" }
        const others = listed.filter((each) => each !== organisation)
        const read = organisationInputOf(base)
        const held = organisationInputOf(organisation)
        const texts = changedTexts(edit)
        const conflicts = texts
          .filter(
            (text) =>
              !sameName(held[text], read[text]) &&
              !sameName(held[text], input[text]),
          )
          .map((text) => organisationConflict(edit, text, { ...held[text] }))
        if (conflicts.length > 0) return { status: "refused", conflicts }
        if (texts.includes("name") && englishNameTaken(input.name.en, others)) {
          return { status: "name-taken" }
        }
        const language = texts.includes("abbreviation")
          ? abbreviationTakenIn(input.abbreviation, others)
          : undefined
        if (language) return { status: "abbreviation-taken", language }
        const changed = Object.fromEntries(
          texts.map((text) => [text, { ...input[text] }]),
        )
        const national =
          base.national === input.national ? held.national : input.national
        Object.assign(
          organisation,
          organisationOf(base.id, { ...held, ...changed, national }),
        )
        return { status: "saved", organisation: structuredClone(organisation) }
      }),
    retireOrganisation: (id) => moveEntry(organisationList, id, "retire"),
    reinstateOrganisation: (id) => moveEntry(organisationList, id, "reinstate"),
  }

  /**
   * As the API refuses a choice newly made of a retired entry, and keeps one the roadmap
   * or item already has: `null` when `writes`, the values that differ, make none.
   */
  const refusedChoices = (
    roadmap: Roadmap,
    writes: PublishWrites,
  ): NotListedRefusal | null => {
    const retired = new Set(
      [
        ...(lists.categories ?? []),
        ...(lists.organisations instanceof AppError ? [] : lists.organisations),
      ].flatMap(({ id, retiredAt }) => (retiredAt === null ? [] : [id])),
    )
    const stored = storedItems(roadmap.id)
    const edited = [...new Set(writes.items.map(({ index }) => index))]
    const given = [
      ...edited.map((index) => ({
        item: stored[index],
        itemId: stored[index]?.id ?? null,
        fields: writes.items.filter((each) => each.index === index),
      })),
      ...writes.newItems.map(({ id, fields }) => ({
        item: undefined,
        itemId: id,
        fields,
      })),
    ]
    const unlisted = {
      fields: writes.roadmap.flatMap(({ field, value }) =>
        field === "categoryId" && retired.has(value)
          ? [{ field, id: value }]
          : [],
      ),
      items: given.flatMap(({ item, itemId, fields }) => {
        const valueOf = (field: EditableItemField) =>
          fields.find((each) => each.field === field)?.value
        const organisationIds = organisationIdsOf(
          valueOf("organisationIds") ?? "",
        ).filter((id) => retired.has(id) && !item?.organisationIds.includes(id))
        if (organisationIds.length === 0) return []
        const title = {
          cy: item?.title.cy ?? "",
          en: valueOf("title") ?? item?.title.en ?? "",
        }
        return [{ itemId, title, tags: [], organisationIds }]
      }),
    }
    return unlisted.fields.length + unlisted.items.length > 0
      ? { status: "not-listed", unlisted }
      : null
  }

  return {
    listsAdmin,
    coLead(edit) {
      if (roadmaps instanceof AppError) throw roadmaps
      edit(roadmaps, storedItems)
    },
    retire(id) {
      const entry = [...categoryList(), ...organisationList()].find(
        (each) => each.id === id,
      )
      if (!entry)
        throw new Error(`No category or organisation has the id ${id}`)
      entry.retiredAt = RETIRED_AT
    },
    listRoadmaps: ({ signal } = {}) =>
      respond(signal, (list) => {
        if (rereadFails) throw new AppError("network")
        return keptRows(list).map((roadmap) => structuredClone(roadmap))
      }),
    listFamilies: ({ signal } = {}) =>
      respond(signal, () => cloneList(lists.families)),
    listCategories: ({ signal } = {}) =>
      respond(signal, () => cloneList(lists.categories)),
    listOrganisations: ({ signal } = {}) =>
      respond(signal, () => structuredClone(organisationList())),
    listTags: ({ signal } = {}) => respond(signal, () => cloneList(tags)),
    newItemId,
    listRoadmapItems: (roadmapId, { signal } = {}) =>
      respond(signal, (list) => {
        if (rereadFails) throw new AppError("network")
        if (!list.some(({ id }) => id === roadmapId)) {
          throw new AppError("not-found", {
            message: `No roadmap has the id ${roadmapId}`,
          })
        }
        return readItems(storedItems(roadmapId)).map((item) =>
          structuredClone(item),
        )
      }),
    publishRoadmapChanges: (roadmapId, changes, { signal } = {}) =>
      respond(signal, (list) => {
        const snapshot = snapshotOf(kept(list, roadmapId))
        const plan = planRoadmapPublish(changes, snapshot)
        if (plan.kind === "settled") return plan.outcome
        // A plan to write is made only over a snapshot.
        const roadmap = snapshot?.roadmap
        if (roadmap === undefined) throw new AppError("unknown")
        const refused = refusedChoices(roadmap, plan.writes)
        if (refused) return refused
        signal?.throwIfAborted()

        return settleWrite("published", {
          apply: () => {
            apply(roadmap, plan.writes)
          },
          overwrite: () => {
            overwriteFirst(roadmap, plan.writes)
          },
          readBack: () =>
            heldWrites(plan.writes, snapshotOf(kept(list, roadmapId))),
        })
      }),
    addRoadmap: (input, { signal } = {}) =>
      respond(signal, (list): NewRoadmapOutcome => {
        if (noStartingPoint) {
          throw new AppError("invalid-data", {
            message: "Nothing to start a roadmap from",
          })
        }
        /** Every name in use: those its roadmaps' items are under, and those kept apart. */
        const inUse = () => ({
          roadmaps: list,
          names: [
            ...list.map(({ itemsLocation }) => itemsLocation),
            ...otherNames,
          ],
        })
        const plan = planNewRoadmap(input, {
          ...inUse(),
          ...lists,
          categories: lists.categories && activeEntries(lists.categories),
        })
        if (plan.kind === "settled") return plan.outcome
        signal?.throwIfAborted()

        if (write !== undefined && "fails" in write) {
          throw new AppError(write.fails)
        }
        const row = structuredClone(plan.roadmap)
        if (write?.lost !== "not-applied") list.push(row)
        if (write === undefined) {
          return { status: "added", roadmap: plan.roadmap }
        }
        if (write.lost === "reread-fails") {
          rereadFails = true
          return { status: "unconfirmed" }
        }
        // A roadmap's items are kept under its short name, as in Sheets.
        const settled = settleLostNewRoadmap(
          list.includes(row) ? plan.roadmap : null,
          plan.roadmap.itemsLocation,
          inUse(),
        )
        if (settled === null) throw new AppError("network")
        return settled
      }),
    addFamily: (input, { signal } = {}) =>
      respond(signal, () => {
        const families = familyList()
        const plan = planNewFamily(input, families)
        if (plan.kind === "settled") return plan.outcome
        const family = api ? { ...plan.family, name: input.name } : plan.family
        return writeFamily(family, () => {
          families.push(structuredClone(family))
        })
      }),
    changeFamily: (edit, { signal } = {}) =>
      respond(signal, (list) => {
        const families = familyList()
        const plan = planFamilyChange(
          api
            ? {
                ...edit,
                members: familyMembers(list, edit.family.id).map(
                  ({ id }) => id,
                ),
              }
            : edit,
          { families, roadmaps: list },
        )
        if (plan.kind === "settled") return plan.outcome
        const { members } = plan
        const family =
          api && edit.changes.name
            ? { ...plan.family, name: edit.changes.name }
            : plan.family
        return writeFamily(family, () => {
          const at = families.findIndex(({ id }) => id === family.id)
          families[at] = structuredClone(family)
          for (const roadmap of members) setFamily(roadmap, family)
        })
      }),
    matchRoadmapToLists: (loaded, { signal } = {}) =>
      respond(signal, (list) => {
        familyList()
        const current = kept(list, loaded.id)
        const plan = planListMatch(loaded, current)
        if (plan.kind === "settled") {
          return plan.outcome.status === "changed"
            ? {
                ...plan.outcome,
                roadmap: structuredClone(plan.outcome.roadmap),
              }
            : plan.outcome
        }
        // A plan to write is made only over a listed roadmap.
        if (current === undefined) throw new AppError("unknown")
        if (write !== undefined && "fails" in write) {
          throw new AppError(write.fails)
        }
        // Its shown values are the lists' already: matching clears the flag.
        if (write?.lost !== "not-applied") {
          current.outOfStep = false
          current.copied = inStep(current).copied
        }
        if (write === undefined) return { status: "matched" as const }
        if (write.lost === "reread-fails") rereadFails = true
        if (rereadFails) return { status: "unconfirmed" as const }
        if (current.outOfStep) throw new AppError("network")
        return { status: "matched" as const }
      }),
    setRoadmapPublished: (loaded, change, { signal } = {}) =>
      respond(signal, (list): PublishedStateOutcome => {
        const rowsOf = () => list.filter(({ id }) => id === loaded.id)
        const rows = rowsOf()
        const found = findPublishedStateRow(loaded, change, rows.map(stateRow))
        if (found.kind === "settled") return structuredClone(found.outcome)
        const row = rows[found.index]
        // The found row is one of those given.
        if (row === undefined) throw new AppError("unknown")
        const problems = found.check ? problemsOf(row) : []
        const plan = planPublishedStateWrite(
          found,
          change,
          problems,
          needsItems(found, change, problems) ? snapshotOf(row) : null,
        )
        if (plan.kind === "settled") return plan.outcome
        signal?.throwIfAborted()
        return settleWrite("set", {
          apply: () => {
            if (plan.writeState) {
              row.published = change.published
              writtenOver.delete(row)
            }
            if (plan.writes) apply(row, plan.writes)
          },
          overwrite: () => {
            // A co-lead writes over the state first when the plan changes it.
            if (plan.writeState) {
              row.published = false
              writtenOver.set(row, null)
            } else if (plan.writes) overwriteFirst(row, plan.writes)
          },
          readBack: () => {
            const again = rowsOf()
            const at = again[findLoadedRow(loaded, change, again.map(stateRow))]
            return heldPublishedState(
              change,
              plan,
              at && stateRow(at),
              plan.writes ? snapshotOf(at) : null,
            )
          },
        })
      }),
  }
}

/** The rows the list keeps, in row order: per id, the first published, else the first. */
function keptRows(rows: readonly Roadmap[]): Roadmap[] {
  return rows.filter((row) => kept(rows, row.id) === row)
}

/** The row the list keeps for this id (ADR-009). */
function kept(rows: readonly Roadmap[], id: string): Roadmap | undefined {
  const withId = rows.filter((row) => row.id === id)
  return withId.find(({ published }) => published) ?? withId[0]
}

/** `#aabbcc` as the three-digit colour it expands from, `#abc`. */
function shortColour(colour: string | null): string {
  const [, r = "", , g = "", , b = ""] = colour ?? ""
  return `#${r}${g}${b}`
}

/** Items as a read gives them: a repeat of an earlier item's ID has no ID. */
function readItems(stored: readonly RoadmapItem[]): RoadmapItem[] {
  const seen = new Set<string>()
  return stored.map((item) => {
    if (item.id === null) return item
    if (seen.has(item.id)) return { ...item, id: null }
    seen.add(item.id)
    return item
  })
}

/**
 * Sets a roadmap's family as a later read gives it: the family's names and colour, or,
 * for none, no family and the colour left as it was.
 */
function setFamily(roadmap: Roadmap, family: Family | null): void {
  roadmap.familyId = family?.id ?? null
  roadmap.family = family ? { ...family.name } : null
  roadmap.familyNotListed = false
  if (family) roadmap.colour = family.colour
  // The row's copies are written with it (ADR-013).
  roadmap.copied.family = roadmap.family
  roadmap.copied.colour = roadmap.colour
}

/** Sets a roadmap's category as a later read gives it. */
function setCategory(roadmap: Roadmap, category: Category | null): void {
  roadmap.categoryId = category?.id ?? null
  roadmap.category = category ? { ...category.name } : null
  roadmap.copied.category = roadmap.category?.en ?? ""
}

/**
 * Sets a roadmap's English or date as a later read gives it: blank optional text is
 * none, and so is a date that is no `YYYY-MM-DD` date, such as a co-lead's text.
 */
function setRoadmapText(
  roadmap: Roadmap,
  field: Exclude<EditableRoadmapField, RoadmapChoiceField>,
  value: string,
): void {
  switch (field) {
    case "title":
      roadmap.title = { ...roadmap.title, en: value }
      return
    case "productLead":
      roadmap.productLead = value === "" ? null : value
      return
    case "lastUpdated":
      roadmap.lastUpdated = isCalendarDate(value) ? value : null
      return
    default:
      roadmap[field] =
        value === "" ? null : { en: value, cy: roadmap[field]?.cy ?? "" }
  }
}

/**
 * Sets an item's English, placement, tags, organisations or details as a later read
 * gives it: blank optional text is none, a value no placement has leaves the item
 * unplaced with it as its horizon, written tags are English alone, written details
 * keep the Welsh outline, and written organisations hold known ones only.
 */
function setItemValue(
  item: RoadmapItem,
  field: EditableItemField,
  value: string,
): void {
  if (field === "placement") {
    const placed = isRoadmapPlacement(value)
    item.placement = placed ? value : null
    item.writtenHorizon = placed ? null : value
  } else if (field === "tags") {
    // The plan writes tags only to an item with no Welsh ones (STY-037 S22).
    item.tags = tagsOf(value).map((en) => ({ id: null, en, cy: "" }))
  } else if (field === "organisationIds") {
    item.organisationIds = organisationIdsOf(value)
    item.unknownOrganisations = []
  } else if (field === "details") {
    // The English outline alone: the Welsh is its own (STY-151 S1).
    item.details = { en: detailsOf(value), cy: item.details.cy }
  } else if (field === "title") {
    item.title = { ...item.title, en: value }
  } else {
    item[field] = value === "" ? null : { en: value, cy: item[field]?.cy ?? "" }
  }
}

function cloneList<T>(list: readonly T[] | null): T[] | null {
  return list?.map((entry) => structuredClone(entry)) ?? null
}
