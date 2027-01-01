import { describe, expect, it } from "vitest"

import {
  addTags,
  indexTenantTags,
  matchLateTags,
  offeredTags,
  OTHER_TAGS_SHOWN,
  renameTag,
  settleTags,
  type TagChoices,
  tagOffers,
  tagsInUse,
  tagsSharing,
  tenantTagChoices,
} from "./item-tags"

/** The other items' tags of STY-037 S3: Patients on three, two on two, one on one. */
const OTHERS = [
  ["Patients", "Appointments"],
  ["Patients", "Clinic staff"],
  ["Patients", "Waiting lists", "Appointments"],
  ["Clinic staff"],
  [],
]
const inUse = tagsInUse(OTHERS)
/** Google Sheets mode's: that roadmap's tags alone, and none. */
const choices: TagChoices = { scope: "roadmap", inUse }
const UNUSED: TagChoices = { scope: "roadmap", inUse: [] }

describe("tagsInUse", () => {
  it("counts the items carrying each tag, most used first, then alphabetical (S3)", () => {
    expect(inUse).toEqual([
      { tag: "Patients", count: 3 },
      { tag: "Appointments", count: 2 },
      { tag: "Clinic staff", count: 2 },
      { tag: "Waiting lists", count: 1 },
    ])
  })

  it("takes spellings that differ only in capitals as one tag, in the most used spelling (S21)", () => {
    expect(
      tagsInUse([["patients"], ["Patients"], ["Patients"], ["Carers"]]),
    ).toEqual([
      { tag: "Patients", count: 3 },
      { tag: "Carers", count: 1 },
    ])
  })

  it("takes the first spelling in the roadmap's order when two are used as often (S21)", () => {
    expect(tagsInUse([["clinic staff"], ["Clinic Staff"]])).toEqual([
      { tag: "clinic staff", count: 2 },
    ])
  })

  it("counts an item once for a tag it repeats in other capitals", () => {
    expect(tagsInUse([["Patients", "patients"]])).toEqual([
      { tag: "Patients", count: 1 },
    ])
  })

  it("is nothing for a roadmap whose other items have no tags (S10)", () => {
    expect(tagsInUse([[], []])).toEqual([])
  })
})

describe("offeredTags", () => {
  it("leaves out the tags the item has, whatever their capitals (S3)", () => {
    expect(offeredTags(inUse, ["patients"], "").map(({ tag }) => tag)).toEqual([
      "Appointments",
      "Clinic staff",
      "Waiting lists",
    ])
  })

  it("keeps only the tags holding what is typed, whatever its capitals (S3)", () => {
    expect(offeredTags(inUse, ["Patients"], " WAI ")).toEqual([
      { tag: "Waiting lists", count: 1 },
    ])
    expect(offeredTags(inUse, ["Patients"], "zzz")).toEqual([])
  })

  it("offers every tag in use to an item with none (S10)", () => {
    expect(offeredTags(inUse, [], "")).toEqual(inUse)
  })
})

describe("addTags", () => {
  it("adds a tag at the end (S2)", () => {
    expect(addTags(["Patients"], "Carers", choices)).toEqual({
      tags: ["Patients", "Carers"],
      added: ["Carers"],
      notes: [],
    })
  })

  it("ends a tag at each comma or line break, trimming each and dropping blanks (S7)", () => {
    expect(
      addTags([], " Carers ,, Clinic  staff\nWaiting lists\r\n", UNUSED).tags,
    ).toEqual(["Carers", "Clinic staff", "Waiting lists"])
  })

  it("adds no tag the item has, whatever its capitals, and says which it has (S4)", () => {
    expect(addTags(["Patients"], "patients", UNUSED)).toEqual({
      tags: ["Patients"],
      added: [],
      notes: [{ kind: "repeat", typed: "patients", tag: "Patients" }],
    })
    expect(addTags(["Patients"], "Carers, carers", UNUSED).tags).toEqual([
      "Patients",
      "Carers",
    ])
  })

  it("adds a typed tag in the spelling the roadmap's other items use, and says so (S21)", () => {
    expect(addTags(["Patients"], "clinic staff", choices)).toEqual({
      tags: ["Patients", "Clinic staff"],
      added: ["Clinic staff"],
      notes: [{ kind: "respelt", typed: "clinic staff", tag: "Clinic staff" }],
    })
  })

  it("says what was added and what was refused of one list (S11)", () => {
    expect(addTags(["Patients"], "Carers, patients", UNUSED)).toEqual({
      tags: ["Patients", "Carers"],
      added: ["Carers"],
      notes: [{ kind: "repeat", typed: "patients", tag: "Patients" }],
    })
  })

  it("adds nothing for blank text", () => {
    expect(addTags(["Patients"], " , ", choices)).toEqual({
      tags: ["Patients"],
      added: [],
      notes: [],
    })
  })
})

describe("renameTag", () => {
  const tags = ["Patients", "Video consultations"]

  it("renames a tag in its place (S6)", () => {
    expect(renameTag(tags, 1, " Video appointments ", choices)).toEqual({
      tags: ["Patients", "Video appointments"],
      notes: [],
    })
  })

  it("drops a tag renamed to one the item has, leaving that one once (S6)", () => {
    expect(renameTag(tags, 1, "patients", choices)).toEqual({
      tags: ["Patients"],
      notes: [
        { kind: "merged", typed: "Video consultations", tag: "Patients" },
      ],
    })
  })

  it("keeps the old name for a blank or unchanged one", () => {
    expect(renameTag(tags, 1, "  ", choices)).toEqual({ tags, notes: [] })
    expect(renameTag(tags, 1, "Video consultations", choices)).toEqual({
      tags,
      notes: [],
    })
  })

  it("keeps a name left as it was read, white space and all", () => {
    const spaced = ["Clinic  staff"]

    expect(renameTag(spaced, 0, "Clinic  staff", choices)).toEqual({
      tags: spaced,
      notes: [],
    })
  })

  it("takes a comma or a line break as a space, so the name stays one tag (S7)", () => {
    expect(renameTag(tags, 1, "Video,calls\nat home", choices).tags).toEqual([
      "Patients",
      "Video calls at home",
    ])
  })

  it("renames to the roadmap's spelling, and says so (S21)", () => {
    expect(renameTag(tags, 1, "clinic staff", choices)).toEqual({
      tags: ["Patients", "Clinic staff"],
      notes: [
        { kind: "respeltRename", typed: "clinic staff", tag: "Clinic staff" },
      ],
    })
  })
})

describe("settleTags", () => {
  it("keeps a name still being changed, then adds text typed but not yet added (S8, S15)", () => {
    expect(
      settleTags(
        ["Patients", "Video consultations"],
        {
          adding: "Carers",
          renaming: { index: 1, name: "Video appointments" },
        },
        choices,
      ),
    ).toEqual({ tags: ["Patients", "Video appointments", "Carers"], notes: [] })
  })

  it("says what was not kept as typed (S4, S21)", () => {
    expect(
      settleTags(
        ["Patients", "Video consultations"],
        { adding: "patients, clinic staff", renaming: null },
        choices,
      ),
    ).toEqual({
      tags: ["Patients", "Video consultations", "Clinic staff"],
      notes: [
        { kind: "repeat", typed: "patients", tag: "Patients" },
        { kind: "respelt", typed: "clinic staff", tag: "Clinic staff" },
      ],
    })
  })

  it("is the tags themselves with nothing half done", () => {
    const tags = ["Patients"]

    expect(settleTags(tags, { adding: " ", renaming: null }, choices)).toEqual({
      tags,
      notes: [],
    })
  })
})

describe("a tenant's tags (STY-253)", () => {
  const tenantOf = (...names: string[]) =>
    indexTenantTags(
      names.map((en, at) => ({ id: `tag-${String(at)}`, en, cy: "" })),
    )
  /** API mode's, over the roadmap's own tags as other items spell them. */
  const withTenant = (
    tenant: string[],
    itemTags: string[][] = [],
    settled = true,
  ) =>
    tenantTagChoices(tagsInUse(itemTags), {
      tenant: tenantOf(...tenant),
      settled,
    })
  const NOTHING = { elsewhere: [], others: [], moreOthers: 0 }

  it("offers the roadmap's tags, then the tenant's others in its order, none twice nor on the item (S1)", () => {
    const offers = tagOffers(
      withTenant(
        ["Waiting lists", "patients", "Carers", "Appointments"],
        [["Appointments", "Clinic staff"], ["Clinic staff"]],
      ),
      ["Patients"],
      "",
    )

    expect(offers).toMatchObject({
      elsewhere: [
        { tag: "Clinic staff", count: 2 },
        { tag: "Appointments", count: 1 },
      ],
      others: [{ tag: "Waiting lists" }, { tag: "Carers" }],
      moreOthers: 0,
      noMatch: false,
    })
  })

  it("puts names that start with the text before those that hold it, whatever the accents or capitals (D4)", () => {
    const choices = withTenant(
      ["Dental care", "Gofal Iechyd", "Cârers", "carbon"],
      [["Self-care"]],
    )

    expect(tagOffers(choices, [], " CAR ")).toMatchObject({
      elsewhere: [{ tag: "Self-care", count: 1 }],
      others: [{ tag: "Cârers" }, { tag: "carbon" }, { tag: "Dental care" }],
    })
  })

  it("holds the text to capitals alone in Google Sheets mode, as before (S2)", () => {
    const accented: TagChoices = {
      scope: "roadmap",
      inUse: tagsInUse([["Cârers"]]),
    }

    expect(tagOffers(accented, [], "car")).toEqual({
      ...NOTHING,
      noMatch: true,
    })
    expect(tagOffers(accented, [], "CÂR").elsewhere).toHaveLength(1)
  })

  it("offers ten of the tenant's others, counting the rest, and all of the roadmap's (D4)", () => {
    const names = (word: string) =>
      Array.from({ length: 13 }, (_, at) => `${word} ${String(at)}`)
    const offers = tagOffers(
      withTenant(names("Shared"), [names("Local")]),
      [],
      "",
    )

    expect(offers.elsewhere).toHaveLength(13)
    expect(offers.others.map(({ tag }) => tag)).toEqual(
      names("Shared").slice(0, OTHER_TAGS_SHOWN),
    )
    expect(offers.moreOthers).toBe(3)
  })

  it.each([
    ["the text matches none", ["Carers"], [], "zzz", true, true],
    ["some may still be read", ["Carers"], [], "zzz", false, false],
    ["the item has every tag", ["Carers"], ["carers"], "zzz", true, false],
    ["the tenant has none", [], [], "zzz", true, false],
  ])(
    "says whether none matches when %s (D4)",
    (_, tenant, tags, text, settled, noMatch) => {
      expect(tagOffers(withTenant(tenant, [], settled), tags, text)).toEqual({
        ...NOTHING,
        noMatch,
      })
    },
  )

  it("shows and adds the tenant's spelling over another item's unsaved one (D3)", () => {
    const choices = withTenant(["Clinic staff"], [["clinic STAFF"]])

    expect(tagOffers(choices, [], "").elsewhere).toMatchObject([
      { tag: "Clinic staff", count: 1 },
    ])
    expect(addTags([], "clinic STAFF", choices).tags).toEqual(["Clinic staff"])
  })

  it("adds, renames and settles to the spelling of a tag past the ten offered (D3)", () => {
    const choices = withTenant([
      ...Array.from(
        { length: OTHER_TAGS_SHOWN },
        (_, at) => `Tag ${String(at)}`,
      ),
      "Carers",
    ])
    expect(tagOffers(choices, [], "").others).not.toContainEqual({
      tag: "Carers",
    })

    expect(addTags([], "carers", choices)).toEqual({
      tags: ["Carers"],
      added: ["Carers"],
      notes: [{ kind: "respelt", typed: "carers", tag: "Carers" }],
    })
    const renamed = {
      tags: ["Carers"],
      notes: [{ kind: "respeltRename", typed: "carers", tag: "Carers" }],
    }
    expect(renameTag(["Patients"], 0, "carers", choices)).toEqual(renamed)
    expect(
      settleTags(
        ["Patients"],
        { adding: "", renaming: { index: 0, name: "carers" } },
        choices,
      ),
    ).toEqual(renamed)
  })

  it("says that new capitals alone leave a tag as it is spelt, in API mode only (D6)", () => {
    const tags = ["Patients"]

    expect(renameTag(tags, 0, "patients", withTenant(["Patients"]))).toEqual({
      tags,
      notes: [{ kind: "respeltRename", typed: "patients", tag: "Patients" }],
    })
    expect(renameTag(tags, 0, "patients", choices)).toEqual({ tags, notes: [] })
  })
})

describe("a tenant's tags by their Welsh names (STY-317)", () => {
  const SAFETY = "Patient safety"
  const SAFETY_CY = "Diogelwch cleifion"
  const withWelsh = (
    names: readonly (readonly [en: string, cy: string])[],
    itemTags: string[][] = [],
  ) =>
    tenantTagChoices(tagsInUse(itemTags), {
      tenant: indexTenantTags(names.map(([en, cy]) => ({ id: en, en, cy }))),
      settled: true,
    })
  const safety = withWelsh([
    [SAFETY, SAFETY_CY],
    ["Carers", ""],
  ])
  /** Two tags of one Welsh name. */
  const shared = withWelsh([
    ["Safety", "Diogelwch"],
    ["Security", "Diogelwch"],
  ])

  it("offers a tag found by its Welsh name with that name, in either group (S4)", () => {
    const welsh = { tag: SAFETY, welsh: SAFETY_CY }
    expect(tagOffers(safety, [], "DIOGELWCH").others).toEqual([welsh])
    expect(
      tagOffers(withWelsh([[SAFETY, SAFETY_CY]], [[SAFETY]]), [], "cleif")
        .elsewhere,
    ).toEqual([{ ...welsh, count: 1 }])
    // Found by its English, it needs no explaining.
    expect(tagOffers(safety, [], "safety").others).toEqual([{ tag: SAFETY }])
  })

  it("offers the tag of that English name first, then those of that Welsh name, in either group (S5, D3)", () => {
    const starts = Array.from(
      { length: OTHER_TAGS_SHOWN },
      (_, at) => `Data ${String(at)}`,
    )
    const named = [
      ["Open data", "Data"],
      ["Statistics", "Data"],
      ["Data", "Gwybodaeth"],
    ] as const
    const first = [
      { tag: "Data" },
      { tag: "Open data", welsh: "Data" },
      { tag: "Statistics", welsh: "Data" },
      { tag: "Data 0" },
    ]
    const others = withWelsh([
      ...starts.map((name) => [name, ""] as const),
      ...named,
    ])
    // The least used last, but for the whole name.
    const elsewhere = withWelsh(named, [
      ["Data 0", "Open data", "Statistics", "Data"],
      ["Data 0", "Open data", "Statistics"],
      ["Data 0"],
    ])

    expect(tagOffers(others, [], "data").others.slice(0, 4)).toEqual(first)
    expect(tagOffers(elsewhere, [], " data").elsewhere).toMatchObject(first)
  })

  it("puts the tag typed before one that differs by an accent (S5)", () => {
    const choices = withWelsh([
      ["Tŷ", ""],
      ["Ty", ""],
    ])

    expect(tagOffers(choices, [], "ty").others).toEqual([
      { tag: "Ty" },
      { tag: "Tŷ" },
    ])
  })

  it("adds, renames and settles to the tag whose whole Welsh name is typed, and says so (S5)", () => {
    const typed = "diogelwch Cleifion"
    const notes = [{ kind: "welsh", typed, tag: SAFETY }]

    expect(addTags([], typed, safety)).toEqual({
      tags: [SAFETY],
      added: [SAFETY],
      notes,
    })
    expect(renameTag(["Video"], 0, typed, safety)).toEqual({
      tags: [SAFETY],
      notes,
    })
    expect(settleTags([], { adding: typed, renaming: null }, safety)).toEqual({
      tags: [SAFETY],
      notes,
    })
  })

  it("adds no second of a tag the item has, typed by its Welsh name (S5)", () => {
    expect(addTags([SAFETY], SAFETY_CY, safety)).toEqual({
      tags: [SAFETY],
      added: [],
      notes: [{ kind: "repeat", typed: SAFETY_CY, tag: SAFETY }],
    })
    expect(renameTag([SAFETY, "Video"], 1, SAFETY_CY, safety)).toEqual({
      tags: [SAFETY],
      notes: [{ kind: "merged", typed: "Video", tag: SAFETY }],
    })
  })

  it.each([
    ["the tenant's", [["Diogelwch", ""] as const], [], []],
    ["another item's", [], [["Diogelwch"]], []],
    ["the item's own", [], [], ["Diogelwch"]],
  ])(
    "takes %s tag of that English name over another's Welsh (S5)",
    (_, tenant, itemTags, tags) => {
      const choices = withWelsh([["Safety", "Diogelwch"], ...tenant], itemTags)

      expect(addTags(tags, "diogelwch", choices).tags).toEqual(["Diogelwch"])
    },
  )

  it("keeps a Welsh name two tags share as typed, to choose between them (D3)", () => {
    expect(addTags(["Carers"], "diogelwch", shared)).toEqual({
      tags: ["Carers", "diogelwch"],
      added: ["diogelwch"],
      notes: [],
    })
    expect(renameTag(["Carers"], 0, "diogelwch", shared)).toEqual({
      tags: ["diogelwch"],
      notes: [],
    })
    expect(tagsSharing("diogelwch", [], shared)).toEqual(["Safety", "Security"])
  })

  it("has nothing to choose for a tag's English name, one tag's Welsh or a name the field opened with (D3)", () => {
    const choices = withWelsh([
      ["Safety", "Diogelwch"],
      ["Security", "Diogelwch"],
      ["Diogelwch", ""],
    ])

    expect(tagsSharing("Diogelwch", [], choices)).toEqual([])
    expect(tagsSharing(SAFETY_CY, [], safety)).toEqual([])
    expect(tagsSharing("Diogelwch", ["Diogelwch"], shared)).toEqual([])
  })

  describe("matchLateTags (S8)", () => {
    it("takes a Welsh name typed before the tags were read as its tag, in its place", () => {
      expect(
        matchLateTags(["Video", SAFETY_CY, "Carers"], ["Video"], safety),
      ).toEqual({
        tags: ["Video", SAFETY, "Carers"],
        notes: [{ kind: "welsh", typed: SAFETY_CY, tag: SAFETY }],
      })
    })

    it("drops it where the item has that tag too", () => {
      expect(matchLateTags([SAFETY_CY, SAFETY], [], safety)).toEqual({
        tags: [SAFETY],
        notes: [{ kind: "merged", typed: SAFETY_CY, tag: SAFETY }],
      })
    })

    it("leaves the tag being renamed, and one that would become it", () => {
      const tags = [SAFETY_CY, "Video"]
      expect(matchLateTags(tags, [], safety, SAFETY_CY).tags).toBe(tags)
      const both = [SAFETY_CY, "patient safety"]
      expect(matchLateTags(both, [], safety, "patient safety").tags).toBe(both)
    })

    it("leaves the tags the field opened with, and a shared name, as they are", () => {
      expect(matchLateTags([SAFETY_CY], [SAFETY_CY], safety).notes).toEqual([])
      expect(matchLateTags(["Diogelwch"], [], shared).notes).toEqual([])
    })
  })
})
