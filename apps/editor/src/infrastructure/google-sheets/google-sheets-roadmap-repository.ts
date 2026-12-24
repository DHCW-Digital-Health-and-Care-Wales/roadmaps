import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"
import { detailsOf, detailsValue } from "@/domain/roadmap/item-details"
import { createItemId } from "@/domain/roadmap/item-id"
import {
  familyHeld,
  familyMembers,
  planFamilyChange,
  planNewFamily,
  type FamilyEdit,
  type FamilyInput,
  type FamilyOutcome,
} from "@/domain/roadmap/family-changes"
import { planListMatch, type MatchOutcome } from "@/domain/roadmap/list-match"
import {
  planNewRoadmap,
  settleLostNewRoadmap,
  type NewRoadmapInput,
  type NewRoadmapOutcome,
  type ShortNamesInUse,
} from "@/domain/roadmap/new-roadmap"
import type { Organisation } from "@/domain/roadmap/organisation"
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
  type PublishedStateChange,
  type PublishedStateOutcome,
  type PublishedStateRow,
  type PublishedStateWrite,
  type PublishProblem,
} from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  type EditableItemField,
  type EditableRoadmapField,
  organisationIdsOf,
  type PublishOutcome,
  type RoadmapChanges,
  type RoadmapChoiceField,
  tagsOf,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { isRoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import type {
  RepositoryReadOptions,
  RoadmapRepository,
} from "@/domain/roadmap/roadmap-repository"
import { AppError, isAppError } from "@/lib/errors"

import { BUILT_IN_ORGANISATIONS } from "./built-in-organisations"
import {
  CATEGORIES_TAB,
  FAMILIES_TAB,
  parseCategories,
  parseFamilies,
  type ListTab,
} from "./list-tab-parser"
import {
  FAMILY_WELSH,
  parseRoadmapIndex,
  type RoadmapIndex,
  type RoadmapIndexEntry,
  type RoadmapIndexWriteColumn,
} from "./roadmap-index-parser"
import {
  HORIZON_VALUES,
  parseRoadmapTab,
  roadmapTabColumns,
  type RoadmapTab,
  type RoadmapTabColumn,
} from "./roadmap-tab-parser"
import type { SheetsClient } from "./sheets-client"
import {
  parseSheetValues,
  parseSpreadsheetMetadata,
  type SpreadsheetMetadata,
  type TabProperties,
} from "./sheets-schemas"
import { TabWriter, type BatchRequest, type TabRows } from "./tab-writer"
import {
  copyTemplateRequests,
  newSheetId,
  TEMPLATE_TAB,
  usableTemplate,
  type TemplateTab,
} from "./template-tab"

/**
 * Partial-response mask: only the tab properties we use (ADR-002, ADR-009), with each
 * grid's size so a publish can grow it (ADR-012), and its frozen rows so a copy of the
 * `Template` can lose its rows (STY-040).
 */
const SPREADSHEET_METADATA_FIELDS =
  "sheets(properties(sheetId,title,index,hidden,gridProperties(rowCount,columnCount,frozenRowCount)))"

/** Every cell as displayed, as the public site's CSV export reads it (ADR-009, ADR-011). */
const SHEET_VALUES_PARAMS = {
  majorDimension: "ROWS",
  valueRenderOption: "FORMATTED_VALUE",
  fields: "values",
} as const

/** The tabs a roadmap's index row may never name as its items. */
const NOT_ITEM_TABS = new Set([TEMPLATE_TAB, FAMILIES_TAB, CATEGORIES_TAB])

/**
 * The roadmap index's column each roadmap field but a family or category is written to
 * (ADR-012): its text, and its date as `YYYY-MM-DD` text (STY-036 D2).
 */
const ROADMAP_COLUMNS: Readonly<
  Record<
    Exclude<EditableRoadmapField, RoadmapChoiceField>,
    RoadmapIndexWriteColumn
  >
> = {
  title: "Title",
  statusLabel: "Status label",
  productLead: "Product Lead",
  vision: "Vision",
  serviceDescription: "Service description",
  lastUpdated: "Last updated",
}

/**
 * The roadmap tab's column each editable item field is written to, an edit's or a new
 * item's (ADR-012, ADR-014, STY-037, STY-039, STY-045): the English one alone, so
 * `Labels (cy)` and `Details (cy)` are never written.
 */
const ITEM_COLUMNS: Readonly<Record<EditableItemField, RoadmapTabColumn>> = {
  title: "Title",
  description: "Description",
  expectedOutcome: "Outcome",
  phase: "Phase",
  placement: "Horizon",
  tags: "Labels",
  organisationIds: "Organisations",
  details: "Details",
}

export interface GoogleSheetsRoadmapRepositoryOptions {
  client: SheetsClient
  spreadsheetId: string
}

/** Every tab by its exact title, hidden or not, and the first: the roadmap index. */
interface TabList {
  tabs: ReadonlyMap<string, TabProperties>
  first: TabProperties
}

/** The `Families` tab as read, parsed and as displayed, to write a family to. */
interface FamilyTab {
  tab: TabRows
  parsed: ListTab<Family>
}

/** The roadmap index as read, linked to the family and category lists (ADR-013). */
interface IndexRead {
  tabs: TabList["tabs"]
  index: RoadmapIndex
  indexTab: TabRows
  /** `null` when there is no `Families` tab. */
  familyTab: FamilyTab | null
  /** `null` without a usable list. */
  families: Family[] | null
  categories: Category[] | null
}

/** One roadmap as read: its index row and its tab, parsed and as displayed. */
interface RoadmapRead extends IndexRead {
  entry: RoadmapIndexEntry
  itemTab: TabRows
  items: RoadmapTab
}

/** Cells of one row of the roadmap index, each under its column. */
type IndexCells = readonly (readonly [RoadmapIndexWriteColumn, string])[]

/**
 * The roadmaps one spreadsheet lists in its roadmap index, its first tab, as the public
 * site reads them (ADR-009): the tab list, then that tab's values, read with the
 * `Families` and `Categories` tabs that link each roadmap to its family and category
 * (ADR-013). A roadmap's items take one more read, of the tab its index row names
 * (ADR-011). A publish makes those reads, then one all-or-nothing `batchUpdate`
 * (ADR-012), which also moves the row of each moved item (STY-051), appends a row
 * for each new item (STY-045) and deletes the row of each item removed (STY-070); so
 * does adding or changing a family (STY-029), and
 * adding a roadmap, which also reads the `Template` tab's header (STY-040).
 */
export class GoogleSheetsRoadmapRepository implements RoadmapRepository {
  readonly #client: SheetsClient
  readonly #spreadsheetPath: string

  constructor({ client, spreadsheetId }: GoogleSheetsRoadmapRepositoryOptions) {
    this.#client = client
    this.#spreadsheetPath = `/${encodeURIComponent(spreadsheetId)}`
  }

  async listRoadmaps(options: RepositoryReadOptions = {}): Promise<Roadmap[]> {
    const { index } = await this.#readRoadmapIndex(options)
    return index.entries.map(({ roadmap }) => roadmap)
  }

  /** Reads the tab list, then the `Families` tab; `null` without a usable one. */
  async listFamilies(
    options: RepositoryReadOptions = {},
  ): Promise<Family[] | null> {
    const tabList = await this.#readTabList(options)
    return (await this.#readFamilyTab(tabList, options))?.parsed.list ?? null
  }

  /** Reads the tab list, then the `Categories` tab; `null` without a usable one. */
  async listCategories(
    options: RepositoryReadOptions = {},
  ): Promise<Category[] | null> {
    const tabList = await this.#readTabList(options)
    return parseCategories(
      await this.#readListTab(tabList, CATEGORIES_TAB, options),
    ).list
  }

  /**
   * The built-in list (ADR-014): the spreadsheet has no `Organisations` tab, so there
   * is nothing to request.
   */
  listOrganisations(
    options: RepositoryReadOptions = {},
  ): Promise<Organisation[]> {
    return Promise.resolve().then(() => {
      options.signal?.throwIfAborted()
      return structuredClone(
        BUILT_IN_ORGANISATIONS.map(({ organisation }) => organisation),
      )
    })
  }

  /** None, asking nothing: a spreadsheet's tags are text on each item, with no list. */
  listTags(options: RepositoryReadOptions = {}): Promise<null> {
    return Promise.resolve().then(() => {
      options.signal?.throwIfAborted()
      return null
    })
  }

  /**
   * Re-reads the tab list and the index on every call, so a renamed tab is found at once
   * (ADR-011 Option 3), then reads the roadmap's tab, published or not. Its problems are
   * not shown yet.
   */
  async listRoadmapItems(
    roadmapId: string,
    options: RepositoryReadOptions = {},
  ): Promise<RoadmapItem[]> {
    const read = await this.#readRoadmap(roadmapId, options)
    if (read === null) {
      throw new AppError("not-found", {
        message: `No roadmap has the id ${roadmapId}`,
      })
    }
    return read.items.items
  }

  /** A new item's ID in the `Item ID` format (ADR-012 Option 6, STY-155 S1). */
  newItemId(): string {
    return createItemId()
  }

  /**
   * Re-reads the roadmap as `listRoadmapItems` does, plans the publish over it, then
   * sends every write in one `batchUpdate`, which Google applies all or nothing
   * (ADR-012): each changed cell, then the row of each moved item, to last in its new
   * placement (STY-051) or to where its placement's pending order has it (STY-050), then
   * a row for each new item, inserted where such an order has it or else put by Google
   * after the last row any value uses as it applies the write, then the row of each
   * item removed, deleted (STY-070). A write whose answer is lost is settled by one
   * more read (Option 16).
   */
  async publishRoadmapChanges(
    roadmapId: string,
    changes: RoadmapChanges,
    { signal }: RepositoryReadOptions = {},
  ): Promise<PublishOutcome> {
    const read = await this.#readRoadmap(roadmapId, { signal })
    if (read === null) return { status: "roadmap-not-found" }
    writableIndex(read)
    const plan = planRoadmapPublish(changes, snapshotOf(read))
    if (plan.kind === "settled") return plan.outcome
    signal?.throwIfAborted()

    return this.#sendBatch<PublishOutcome>(
      batchRequests(read, plan.writes),
      { status: "published" },
      (lost) => this.#settleLostWrite(roadmapId, plan.writes, lost),
    )
  }

  /**
   * Re-reads the index and the lists, and the `Template` tab's header, then copies the
   * `Template` to a tab named for the roadmap and appends its index row, not published,
   * in one `batchUpdate` (STY-040). A write whose answer is lost is settled by one more
   * read, which looks for the tab with the ID this write chose.
   */
  async addRoadmap(
    input: NewRoadmapInput,
    { signal }: RepositoryReadOptions = {},
  ): Promise<NewRoadmapOutcome> {
    const read = await this.#readRoadmapIndex({ signal })
    writableIndex(read)
    const template = await this.#readTemplate(read, { signal })
    const plan = planNewRoadmap(input, {
      ...shortNamesInUse(read),
      families: read.families,
      categories: read.categories,
    })
    if (plan.kind === "settled") return plan.outcome
    signal?.throwIfAborted()

    const { roadmap } = plan
    const sheetId = newSheetId(
      new Set([...read.tabs.values()].map((tab) => tab.sheetId)),
    )
    const index = new TabWriter(read.indexTab, read.index.columns)
    index.append(newIndexRow(read, roadmap))
    return this.#sendBatch<NewRoadmapOutcome>(
      [
        ...copyTemplateRequests(template, {
          sheetId,
          title: roadmap.itemsLocation,
          index: read.tabs.size,
        }),
        ...index.requests(),
      ],
      { status: "added", roadmap },
      (lost) => this.#settleLostRoadmap(roadmap, sheetId, lost),
    )
  }

  /**
   * Re-reads the index once after an add whose answer was lost (S7): the tab this write
   * copied is there, so the roadmap was added; else its short name is in use by
   * another's; else `lost` is rethrown. A failed read is unconfirmed.
   */
  async #settleLostRoadmap(
    roadmap: Roadmap,
    sheetId: number,
    lost: AppError,
  ): Promise<NewRoadmapOutcome> {
    let read: IndexRead
    try {
      read = await this.#readRoadmapIndex({})
    } catch {
      return { status: "unconfirmed" }
    }
    const written = [...read.tabs.values()].some(
      (tab) => tab.sheetId === sheetId,
    )
    // A roadmap's items are kept under its short name.
    const settled = settleLostNewRoadmap(
      written ? roadmap : null,
      roadmap.itemsLocation,
      shortNamesInUse(read),
    )
    if (settled === null) throw lost
    return settled
  }

  /**
   * Re-reads the `Families` tab, then appends the new family after the last row any
   * value uses, in one `batchUpdate`. Google picks the row as it applies the write, so
   * a co-lead's family added meanwhile is never overwritten.
   */
  async addFamily(
    input: FamilyInput,
    { signal }: RepositoryReadOptions = {},
  ): Promise<FamilyOutcome> {
    const tabList = await this.#readTabList({ signal })
    const { tab, parsed, list } = usableFamilyTab(
      await this.#readFamilyTab(tabList, { signal }),
    )
    const plan = planNewFamily(
      input,
      list,
      idsIn(tab, parsed.columns.get("ID")),
    )
    if (plan.kind === "settled") return plan.outcome
    signal?.throwIfAborted()

    const { family } = plan
    const families = new TabWriter(tab, parsed.columns)
    families.append([
      ["ID", family.id],
      ["Name", family.name.en],
      ["Colour", family.colour],
    ])
    return this.#writeFamily(
      families.requests(),
      async () => familyHeld(family, await this.listFamilies()),
      family,
    )
  }

  /**
   * Re-reads the index and the lists as a publish does, then writes the family's
   * changed cells in the `Families` tab and every member's index row, copied from the
   * family as `writeFamily` copies a chosen one (STY-028), in one `batchUpdate`.
   */
  async changeFamily(
    edit: FamilyEdit,
    { signal }: RepositoryReadOptions = {},
  ): Promise<FamilyOutcome> {
    const read = await this.#readRoadmapIndex({ signal })
    const { tab, parsed, list } = usableFamilyTab(read.familyTab)
    writableIndex(read)
    const plan = planFamilyChange(edit, {
      families: list,
      roadmaps: read.index.entries.map(({ roadmap }) => roadmap),
    })
    if (plan.kind === "settled") return plan.outcome
    signal?.throwIfAborted()

    const { family } = plan
    const memberIds = familyMembers(
      read.index.entries.map(({ roadmap }) => roadmap),
      family.id,
    ).map(({ id }) => id)
    const families = new TabWriter(tab, parsed.columns)
    const row = parsed.rows.get(family.id)
    const current = list.find(({ id }) => id === family.id)
    if (row === undefined || current === undefined) {
      throw new AppError("unknown", {
        message: "A planned family has no row in its list",
      })
    }
    if (family.name.en !== current.name.en) {
      families.write(row, "Name", family.name.en)
    }
    if (family.colour !== current.colour) {
      families.write(row, "Colour", family.colour)
    }
    return this.#writeFamily(
      [...families.requests(), ...memberRowWrites(read, family, memberIds)],
      // Held only when the family and the row of every roadmap written hold it (S4),
      // those roadmaps by ID, as a co-lead's rename meanwhile can unlink one by name.
      async () => {
        const again = await this.#readRoadmapIndex({})
        const listed = new Set(
          again.index.entries.map(({ roadmap }) => roadmap.id),
        )
        return (
          familyHeld(family, again.families) &&
          memberIds.every((id) => listed.has(id)) &&
          memberRowWrites(again, family, memberIds).length === 0
        )
      },
      family,
    )
  }

  /**
   * Re-reads the index and the lists, then writes the roadmap's row's family and
   * category cells from them, in one `batchUpdate` (STY-030). A write whose answer is
   * lost is settled by one more read: matched when the roadmap is then in step.
   */
  async matchRoadmapToLists(
    loaded: Roadmap,
    { signal }: RepositoryReadOptions = {},
  ): Promise<MatchOutcome> {
    const read = await this.#readRoadmapIndex({ signal })
    usableFamilyTab(read.familyTab)
    writableIndex(read)
    const entry = read.index.entries.find(
      ({ roadmap }) => roadmap.id === loaded.id,
    )
    const plan = planListMatch(loaded, entry?.roadmap)
    if (plan.kind === "settled") return plan.outcome
    // A plan to write is made only over a listed roadmap.
    if (entry === undefined) throw new AppError("unknown")
    signal?.throwIfAborted()

    const index = new TabWriter(read.indexTab, read.index.columns)
    const row = new IndexRowWriter(read, entry, index)
    const { familyId, categoryId } = entry.roadmap
    if (familyId !== null) row.writeFamily(familyId)
    if (categoryId !== null) row.writeCategory(categoryId)
    const requests = index.requests()
    const matched: MatchOutcome = { status: "matched" }
    if (requests.length === 0) return matched

    return this.#sendBatch(
      requests,
      matched,
      whenHeld(matched, async () => {
        const again = await this.#readRoadmapIndex({})
        return (
          again.index.entries.find(({ roadmap }) => roadmap.id === loaded.id)
            ?.roadmap.outOfStep === false
        )
      }),
    )
  }

  /**
   * Re-reads the index and finds the row the page loaded among those with its id, reads
   * its tab when publishing it or its pending edits, checks what the public site's sync
   * would fail on, then writes its `Enabled` cell as exactly `Yes` or `No`, with any
   * pending edits, in one `batchUpdate` (STY-035). A missing `Enabled` column is added
   * (D10). A write whose answer is lost is settled by one more read.
   */
  async setRoadmapPublished(
    loaded: Roadmap,
    change: PublishedStateChange,
    { signal }: RepositoryReadOptions = {},
  ): Promise<PublishedStateOutcome> {
    const read = await this.#readRoadmapIndex({ signal })
    writableIndex(read)
    const entries = entriesWithId(read, loaded.id)
    const found = findPublishedStateRow(
      loaded,
      change,
      entries.map((entry) => stateRowOf(read, entry)),
    )
    if (found.kind === "settled") return found.outcome
    const entry = entries[found.index]
    // The found row is one of those given.
    if (entry === undefined) throw new AppError("unknown")

    const sendsChanges = change.published && change.changes !== undefined
    const itemTab =
      found.check || sendsChanges
        ? await this.#readItemTab(read, entry, { signal })
        : null
    const problems = found.check ? syncProblems(read, entry, itemTab) : []
    const roadmapRead = needsItems(found, change, problems)
      ? roadmapReadOf(read, entry, itemTab)
      : null
    const plan = planPublishedStateWrite(
      found,
      change,
      problems,
      roadmapRead && snapshotOf(roadmapRead),
    )
    if (plan.kind === "settled") return plan.outcome
    signal?.throwIfAborted()

    const index = new TabWriter(read.indexTab, read.index.columns)
    if (plan.writeState) {
      index.write(entry.row, "Enabled", change.published ? "Yes" : "No")
    }
    return this.#sendBatch<PublishedStateOutcome>(
      roadmapRead && plan.writes
        ? batchRequests(roadmapRead, plan.writes, index)
        : index.requests(),
      { status: "set" },
      (lost) => this.#settleLostState(loaded, change, plan, lost),
    )
  }

  /**
   * Re-reads the index, and the row's tab when pending edits were sent, once after a
   * write whose answer was lost: all of it held is set, none rethrows `lost`, and
   * anything else, or a failed read, is unconfirmed (S10).
   */
  async #settleLostState(
    loaded: Roadmap,
    change: PublishedStateChange,
    write: PublishedStateWrite,
    lost: AppError,
  ): Promise<PublishedStateOutcome> {
    let held: ReturnType<typeof heldPublishedState>
    try {
      const read = await this.#readRoadmapIndex({})
      const entries = entriesWithId(read, loaded.id)
      const rows = entries.map((entry) => stateRowOf(read, entry))
      const at = findLoadedRow(loaded, change, rows)
      const entry = entries[at]
      const roadmapRead =
        entry && write.writes
          ? roadmapReadOf(read, entry, await this.#readItemTab(read, entry, {}))
          : null
      held = heldPublishedState(
        change,
        write,
        rows[at],
        roadmapRead && snapshotOf(roadmapRead),
      )
    } catch {
      return { status: "unconfirmed" }
    }
    switch (held) {
      case "all":
        return { status: "set" }
      case "none":
        throw lost
      case "some":
        return { status: "unconfirmed" }
    }
  }

  /**
   * Sends a family's writes in one `batchUpdate`, if any. A write whose answer is lost
   * is saved when `held` finds every write in place (`whenHeld`).
   */
  async #writeFamily(
    requests: BatchRequest[],
    held: () => Promise<boolean>,
    family: Family,
  ): Promise<FamilyOutcome> {
    const saved: FamilyOutcome = { status: "saved", family }
    if (requests.length === 0) return saved
    return this.#sendBatch(requests, saved, whenHeld(saved, held))
  }

  /**
   * Sends every write in one `batchUpdate`, which Google applies all or nothing, once
   * and never again: `sent` is its outcome. A write with no HTTP answer may still have
   * been applied (ADR-012 Option 16), so `settleLost` re-reads to give its outcome, or
   * rethrows the failure it is given when nothing was written. Any other failure is
   * thrown as it is.
   */
  async #sendBatch<Outcome>(
    requests: BatchRequest[],
    sent: Outcome,
    settleLost: (lost: AppError) => Promise<Outcome>,
  ): Promise<Outcome> {
    try {
      await this.#client.postJson(`${this.#spreadsheetPath}:batchUpdate`, {
        requests,
      })
    } catch (error) {
      if (isAppError(error) && error.kind === "network") {
        return settleLost(error)
      }
      throw error
    }
    return sent
  }

  /**
   * Re-reads the roadmap once after a write whose answer was lost: every write held is
   * published, none rethrows `lost`, and anything else, or a failed read, is unconfirmed.
   */
  async #settleLostWrite(
    roadmapId: string,
    writes: PublishWrites,
    lost: AppError,
  ): Promise<PublishOutcome> {
    let snapshot: RoadmapSnapshot | null
    try {
      const read = await this.#readRoadmap(roadmapId, {})
      snapshot = read && snapshotOf(read)
    } catch {
      return { status: "unconfirmed" }
    }
    switch (heldWrites(writes, snapshot)) {
      case "all":
        return { status: "published" }
      case "none":
        throw lost
      case "some":
        return { status: "unconfirmed" }
    }
  }

  /**
   * The roadmap with this id and its items, or `null` when the index lists none. Throws
   * `AppError('invalid-data')` when its tab is missing or can't be read.
   */
  async #readRoadmap(
    roadmapId: string,
    options: RepositoryReadOptions,
  ): Promise<RoadmapRead | null> {
    const indexRead = await this.#readRoadmapIndex(options)
    const entry = indexRead.index.entries.find(
      ({ roadmap }) => roadmap.id === roadmapId,
    )
    if (entry === undefined) return null
    return roadmapReadOf(
      indexRead,
      entry,
      await this.#readItemTab(indexRead, entry, options),
    )
  }

  /**
   * The tab the row names as its items, or `null` when there is none, matched exactly as
   * the index's `missing-tab` problem is (STY-020 D3). Throws `AppError('invalid-data')`
   * when it names a tab that is never a roadmap's items (ADR-011 to ADR-013).
   */
  async #readItemTab(
    read: IndexRead,
    entry: RoadmapIndexEntry,
    options: RepositoryReadOptions,
  ): Promise<TabRows | null> {
    const properties = read.tabs.get(entry.tabName)
    if (properties === undefined) return null
    if (
      NOT_ITEM_TABS.has(entry.tabName) ||
      properties.sheetId === read.indexTab.properties.sheetId
    ) {
      throw new AppError("invalid-data", {
        message: `Roadmap ${entry.roadmap.id} names the ${entry.tabName} tab`,
      })
    }
    return { properties, rows: await this.#readTab(entry.tabName, options) }
  }

  /**
   * The parsed roadmap index, linked to the family and category lists, read alongside
   * it. Its problems and theirs are not shown yet (ADR-009).
   */
  async #readRoadmapIndex(options: RepositoryReadOptions): Promise<IndexRead> {
    const tabList = await this.#readTabList(options)
    const [rows, familyTab, categoryRows] = await Promise.all([
      this.#readTab(tabList.first.title, options),
      this.#readFamilyTab(tabList, options),
      this.#readListTab(tabList, CATEGORIES_TAB, options),
    ])
    const families = familyTab?.parsed.list ?? null
    const categories = parseCategories(categoryRows).list
    return {
      tabs: tabList.tabs,
      index: parseRoadmapIndex(rows, {
        tabTitles: new Set(tabList.tabs.keys()),
        families,
        categories,
      }),
      indexTab: { properties: tabList.first, rows },
      familyTab,
      families,
      categories,
    }
  }

  /** The `Families` tab, read and parsed, or `null` when there is none. */
  async #readFamilyTab(
    tabList: TabList,
    options: RepositoryReadOptions,
  ): Promise<FamilyTab | null> {
    const properties = tabList.tabs.get(FAMILIES_TAB)
    const rows = await this.#readListTab(tabList, FAMILIES_TAB, options)
    if (properties === undefined || rows === null) return null
    return { tab: { properties, rows }, parsed: parseFamilies(rows) }
  }

  async #readTabList({ signal }: RepositoryReadOptions): Promise<TabList> {
    const { sheets } = parseSpreadsheetMetadata(
      await this.#client.getJson(this.#spreadsheetPath, {
        searchParams: { fields: SPREADSHEET_METADATA_FIELDS },
        signal,
      }),
    )
    return {
      tabs: new Map(
        sheets.map(({ properties }) => [properties.title, properties]),
      ),
      first: firstTab(sheets),
    }
  }

  /**
   * The rows of the list tab with exactly this title, or `null` when there is none: the
   * roadmap index is never a list (ADR-013).
   */
  async #readListTab(
    { tabs, first }: TabList,
    title: string,
    options: RepositoryReadOptions,
  ): Promise<string[][] | null> {
    const properties = tabs.get(title)
    if (properties === undefined || properties.sheetId === first.sheetId) {
      return null
    }
    return this.#readTab(title, options)
  }

  /**
   * The `Template` tab, checked by its header row, the only part of it ever read
   * (ADR-011). Throws `AppError('invalid-data')` when it can't be copied (STY-040 S6).
   */
  async #readTemplate(
    { tabs }: IndexRead,
    options: RepositoryReadOptions,
  ): Promise<TemplateTab> {
    const properties = tabs.get(TEMPLATE_TAB)
    // Nothing is asked of a tab that is not there, or has no cells to read.
    const [header = []] =
      properties?.gridProperties === undefined
        ? []
        : await this.#readRange(`${quoteTabTitle(TEMPLATE_TAB)}!1:1`, options)
    return usableTemplate(properties, header)
  }

  /** Every row of the tab with this title, as displayed. */
  #readTab(title: string, options: RepositoryReadOptions): Promise<string[][]> {
    return this.#readRange(quoteTabTitle(title), options)
  }

  /** The rows of a range in A1 notation, as displayed. */
  async #readRange(
    range: string,
    { signal }: RepositoryReadOptions,
  ): Promise<string[][]> {
    return parseSheetValues(
      await this.#client.getJson(
        `${this.#spreadsheetPath}/values/${encodeURIComponent(range)}`,
        { searchParams: SHEET_VALUES_PARAMS, signal },
      ),
    )
  }
}

/**
 * How a write with no partial outcome settles a lost answer: `sent` when a re-read by
 * `held` finds every write in place, unconfirmed when the re-read fails (DEF-015), else
 * the failure is rethrown.
 */
function whenHeld<Outcome>(sent: Outcome, held: () => Promise<boolean>) {
  return async (
    lost: AppError,
  ): Promise<Outcome | { status: "unconfirmed" }> => {
    let found: boolean
    try {
      found = await held()
    } catch {
      return { status: "unconfirmed" }
    }
    if (!found) throw lost
    return sent
  }
}

/** Throws `AppError('invalid-data')` when the roadmap index is the `Template` tab (ADR-012). */
function writableIndex(read: IndexRead): void {
  if (read.indexTab.properties.title === TEMPLATE_TAB) {
    throw new AppError("invalid-data", {
      message: `The roadmap index is the ${TEMPLATE_TAB} tab`,
    })
  }
}

/**
 * The roadmap with its items, from its row and the tab it names. Throws
 * `AppError('invalid-data')` without the tab, or when its items can't be read.
 */
function roadmapReadOf(
  read: IndexRead,
  entry: RoadmapIndexEntry,
  itemTab: TabRows | null,
): RoadmapRead {
  if (itemTab === null) {
    throw new AppError("invalid-data", {
      message: `Roadmap ${entry.roadmap.id} names a tab that does not exist`,
    })
  }
  return { ...read, entry, itemTab, items: parseRoadmapTab(itemTab.rows) }
}

/** Every index row with this id, kept by the list or not, in row order. */
function entriesWithId(read: IndexRead, id: string): RoadmapIndexEntry[] {
  return read.index.everyEntry.filter(({ roadmap }) => roadmap.id === id)
}

/** The row as `findPublishedStateRow` reads it: its `Enabled` cell exactly (D9). */
function stateRowOf(
  read: IndexRead,
  entry: RoadmapIndexEntry,
): PublishedStateRow {
  const enabled = indexCell(read, entry, "Enabled").trim()
  return {
    roadmap: entry.roadmap,
    written: enabled === "Yes" ? true : enabled === "No" ? false : null,
  }
}

/**
 * What the public site's sync would fail on were the row enabled, apart from another
 * enabled row with its id (STY-035 S4): a `Sheet` naming no tab, a tab without a
 * `Title` or `Horizon` column, or a `#rgb` colour (`docs/analysis/roadmaps-tab-format.md`).
 */
function syncProblems(
  read: IndexRead,
  entry: RoadmapIndexEntry,
  itemTab: TabRows | null,
): PublishProblem[] {
  const location = entry.tabName
  const problems: PublishProblem[] = []
  if (itemTab === null) {
    problems.push({ code: "items-missing", location })
  } else {
    const columns = roadmapTabColumns(itemTab.rows)
    if (!columns.has("Title")) {
      problems.push({ code: "items-field-missing", location, field: "title" })
    }
    if (!columns.has("Horizon")) {
      problems.push({
        code: "items-field-missing",
        location,
        field: "placement",
      })
    }
  }
  const colour = indexCell(read, entry, "Colour").trim()
  if (/^#[0-9a-f]{3}$/i.test(colour)) {
    problems.push({ code: "short-colour", colour })
  }
  return problems
}

/** The row's cell in `column` as written, `""` for a column the header lacks. */
function indexCell(
  read: IndexRead,
  entry: RoadmapIndexEntry,
  column: RoadmapIndexWriteColumn,
): string {
  const at = read.index.columns.get(column)
  return at === undefined ? "" : (read.indexTab.rows[entry.row - 1]?.[at] ?? "")
}

/**
 * The tab with the lowest index, hidden or not: the public site's first tab. Google
 * omits an index of 0. Throws `AppError('invalid-data')` with no tabs.
 */
function firstTab(sheets: SpreadsheetMetadata["sheets"]): TabProperties {
  const [first] = sheets
    .map(({ properties }) => properties)
    .toSorted((a, b) => (a.index ?? 0) - (b.index ?? 0))
  if (first === undefined) {
    throw new AppError("invalid-data", {
      message: "The spreadsheet has no tabs",
    })
  }
  return first
}

/** A1 notation for a whole tab: its title in single quotes, any quote doubled. */
function quoteTabTitle(title: string): string {
  return `'${title.replaceAll("'", "''")}'`
}

/**
 * The `Families` tab and its list, to write to. Throws `AppError('invalid-data')`
 * without a usable list (STY-029 S7).
 */
function usableFamilyTab(
  familyTab: FamilyTab | null,
): FamilyTab & { list: Family[] } {
  const list = familyTab?.parsed.list
  if (familyTab === null || list === undefined || list === null) {
    throw new AppError("invalid-data", { message: "No usable family list" })
  }
  return { ...familyTab, list }
}

/**
 * The writes copying `family` (STY-028's `writeFamily`) to the index rows of the
 * roadmaps `memberIds` names, as read, where they differ: none once a change to it is
 * in place.
 */
function memberRowWrites(
  read: IndexRead,
  family: Family,
  memberIds: readonly string[],
): BatchRequest[] {
  const changed: IndexRead = {
    ...read,
    families:
      read.families?.map((each) => (each.id === family.id ? family : each)) ??
      null,
  }
  const index = new TabWriter(read.indexTab, read.index.columns)
  const members = new Set(memberIds)
  for (const entry of read.index.entries) {
    if (!members.has(entry.roadmap.id)) continue
    new IndexRowWriter(changed, entry, index).writeFamily(family.id)
  }
  return index.requests()
}

/**
 * The short names in use (STY-040 S4): every roadmap listed, and every tab's title,
 * with the titles the editor keeps for its own tabs, there or not.
 */
function shortNamesInUse({ tabs, index }: IndexRead): ShortNamesInUse {
  return {
    roadmaps: index.entries.map(({ roadmap }) => roadmap),
    names: [...tabs.keys(), ...NOT_ITEM_TABS],
  }
}

/**
 * A new roadmap's index row (STY-040 S2): its short name as `Sheet`, `Enabled` exactly
 * `No`, its title and product lead, and its family and category copied from the lists
 * as a publish copies a chosen one. Every other cell is left empty.
 */
function newIndexRow(read: IndexRead, roadmap: Roadmap): IndexCells {
  const { familyId, categoryId } = roadmap
  return [
    ["Sheet", roadmap.itemsLocation],
    ["Enabled", "No"],
    ["Title", roadmap.title.en],
    ["Product Lead", roadmap.productLead ?? ""],
    ...(familyId === null
      ? []
      : familyCells(listed(read.families, familyId, "family"))),
    ...(categoryId === null
      ? []
      : categoryCells(listed(read.categories, categoryId, "category"))),
  ]
}

/**
 * The index cells a roadmap's family is copied to (ADR-013): `null`, no family, blanks
 * all but `Colour`, which is never written without a family.
 */
function familyCells(family: Family | null): IndexCells {
  return [
    ["Family ID", family?.id ?? ""],
    ["Family", family?.name.en ?? ""],
    [FAMILY_WELSH, family?.name.cy ?? ""],
    ...(family ? [["Colour", family.colour] as const] : []),
  ]
}

/** The index cells a roadmap's category is copied to: `null`, no category, blanks both. */
function categoryCells(category: Category | null): IndexCells {
  return [
    ["Category ID", category?.id ?? ""],
    ["Category", category?.name.en ?? ""],
  ]
}

/**
 * Every ID the tab's rows hold in the column at `column`, in a row its parser keeps or
 * skips, so a new ID repeats none; no IDs for a tab without the column.
 */
function idsIn({ rows }: TabRows, column: number | undefined): Set<string> {
  return new Set(
    column === undefined
      ? []
      : rows.slice(1).flatMap((row) => {
          const id = row[column]?.trim() ?? ""
          return id === "" ? [] : [id]
        }),
  )
}

/** The roadmap as the publish plan needs it. */
function snapshotOf({
  entry,
  items,
  itemTab,
  families,
  categories,
}: RoadmapRead): RoadmapSnapshot {
  return {
    roadmap: entry.roadmap,
    items: items.items,
    repeatedIds: new Set(
      items.problems.flatMap(({ code, value }) =>
        code === "duplicate-item-id" && value !== null ? [value] : [],
      ),
    ),
    takenIds: idsIn(itemTab, items.columns.get("Item ID")),
    missingLists: new Set([
      ...(families === null ? (["familyId"] as const) : []),
      ...(categories === null ? (["categoryId"] as const) : []),
    ]),
    organisationIds: new Set(
      BUILT_IN_ORGANISATIONS.map(({ organisation }) => organisation.id),
    ),
  }
}

/**
 * The requests that make `writes`, after any `index` already holds: growing grids
 * first, then headers, then cells, at the rows as read, then each moved item's row
 * (STY-051, STY-050), then a row for each new item: inserted just before the item a
 * pending order puts after it, or else appended after the tab's last row in use
 * (STY-045, STY-050 S8), then each removed item's row deleted, or cleared when it
 * would leave the tab no row that is not frozen (STY-070).
 */
function batchRequests(
  read: RoadmapRead,
  writes: PublishWrites,
  index = new TabWriter(read.indexTab, read.index.columns),
) {
  const indexRow = new IndexRowWriter(read, read.entry, index)
  for (const { field, value } of writes.roadmap) {
    switch (field) {
      case "familyId":
        indexRow.writeFamily(value)
        break
      case "categoryId":
        indexRow.writeCategory(value)
        break
      default:
        index.write(read.entry.row, ROADMAP_COLUMNS[field], value)
    }
  }
  indexRow.linkIds(writes)
  const tab = new TabWriter(read.itemTab, read.items.columns)
  const rowOf = (i: number) => {
    const row = read.items.rows[i]
    // The plan's indexes are into the items read, each with its row.
    if (row === undefined) throw new AppError("unknown")
    return row
  }
  for (const { index: i, field, value } of writes.items) {
    tab.write(rowOf(i), ITEM_COLUMNS[field], itemCell(field, value))
  }
  for (const { index: i, id } of writes.ids) {
    tab.write(rowOf(i), "Item ID", id)
  }
  for (const move of writes.moves) {
    tab.move(
      rowOf(move.index),
      "after" in move
        ? { after: rowOf(move.after) }
        : { before: rowOf(move.before) },
    )
  }
  for (const { id, fields, before } of writes.newItems) {
    const cells = [
      ["Item ID", id] as const,
      ...fields.map(
        ({ field, value }) =>
          [ITEM_COLUMNS[field], itemCell(field, value)] as const,
      ),
    ]
    if (before === undefined) tab.append(cells)
    else tab.insert(rowOf(before), cells)
  }
  for (const { index: i } of writes.removals) tab.remove(rowOf(i))
  return [...index.requests(), ...tab.requests()]
}

/**
 * What an item's cell holds for `value`, an edit's or a new item's: a placement as its
 * `Horizon` value, tags in order separated by `, `, as the public site reads them
 * (STY-037 D5), organisations as the sheet spells them, national first, then by spelling,
 * separated by `, ` (ADR-014, STY-034 D7): known ones only, so an unknown one written
 * there goes; and details as `detailsValue` holds them, a line each (STY-039 S14).
 */
function itemCell(field: EditableItemField, value: string): string {
  switch (field) {
    case "placement":
      // The plan publishes one of the six placements only.
      if (!isRoadmapPlacement(value)) throw new AppError("unknown")
      return HORIZON_VALUES[value]
    case "tags":
      return tagsOf(value).join(", ")
    case "organisationIds":
      return organisationsCell(organisationIdsOf(value))
    case "details":
      return detailsValue(detailsOf(value))
    default:
      return value
  }
}

/** The cell naming the organisations with `ids`, in the order the public site writes. */
function organisationsCell(ids: readonly string[]): string {
  const chosen = BUILT_IN_ORGANISATIONS.filter(({ organisation }) =>
    ids.includes(organisation.id),
  )
  // The plan publishes organisations the list holds only.
  if (chosen.length !== ids.length) throw new AppError("unknown")
  return chosen
    .sort(
      (a, b) =>
        Number(b.organisation.national) - Number(a.organisation.national) ||
        a.sheetValue.localeCompare(b.sheetValue, "en"),
    )
    .map(({ sheetValue }) => sheetValue)
    .join(", ")
}

/**
 * Writes a roadmap's index row's family and category cells, copied from the lists as
 * re-read for the write (ADR-013), each only when it changes: a cell already holding
 * its value, or a blank for a column the header lacks, is left alone.
 */
class IndexRowWriter {
  readonly #read: IndexRead
  readonly #entry: RoadmapIndexEntry
  readonly #index: TabWriter<RoadmapIndexWriteColumn>

  constructor(
    read: IndexRead,
    entry: RoadmapIndexEntry,
    index: TabWriter<RoadmapIndexWriteColumn>,
  ) {
    this.#read = read
    this.#entry = entry
    this.#index = index
  }

  /** The chosen family's cells (`familyCells`); `""` is no family. */
  writeFamily(id: string): void {
    const family = id === "" ? null : listed(this.#read.families, id, "family")
    this.#writeCells(familyCells(family))
  }

  /** The chosen category's cells (`categoryCells`); `""` is no category. */
  writeCategory(id: string): void {
    const category =
      id === "" ? null : listed(this.#read.categories, id, "category")
    this.#writeCells(categoryCells(category))
  }

  /**
   * The ID of the family and category the row is linked to by name, where its ID cell is
   * blank and `writes` doesn't choose another (STY-028 S4).
   */
  linkIds({ roadmap }: PublishWrites): void {
    const { familyId, categoryId } = this.#entry.roadmap
    const chosen = new Set(roadmap.map(({ field }) => field))
    if (familyId !== null && !chosen.has("familyId")) {
      this.#link("Family ID", familyId)
    }
    if (categoryId !== null && !chosen.has("categoryId")) {
      this.#link("Category ID", categoryId)
    }
  }

  #writeCells(cells: IndexCells): void {
    for (const [column, value] of cells) this.#write(column, value)
  }

  #link(column: "Family ID" | "Category ID", id: string): void {
    if (this.#cell(column).trim() === "") this.#write(column, id)
  }

  #write(column: RoadmapIndexWriteColumn, value: string): void {
    if (this.#cell(column) === value) return
    this.#index.write(this.#entry.row, column, value)
  }

  #cell(column: RoadmapIndexWriteColumn): string {
    return indexCell(this.#read, this.#entry, column)
  }
}

/**
 * The list's entry with this ID. Throws `AppError('invalid-data')` when the list, as
 * re-read for the publish, has none: removed since it was chosen, or no list at all.
 */
function listed<T extends { id: string }>(
  list: readonly T[] | null,
  id: string,
  what: string,
): T {
  const found = list?.find((each) => each.id === id)
  if (found === undefined) {
    throw new AppError("invalid-data", {
      message: `The ${what} list has no ${id}`,
    })
  }
  return found
}
