import { describe, expect, it } from "vitest"

import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"

import {
  applyItemChanges,
  changedParts,
  editItem,
  matchItemChanges,
  reconcileItems,
  settlePublished,
  settleReadBack,
} from "./pending-changes"

describe("a choice of organisations (STY-034)", () => {
  const forCardiff = createTestRoadmapItem("For Cardiff", {
    id: "cardiffx",
    organisationIds: ["cavuhb"],
    unknownOrganisationCodes: ["CAVHB"],
  })

  it("shows the chosen set, whose unknown codes go once published (S2, S4)", () => {
    const chosen = editItem(NO_CHANGES, undefined, forCardiff, 0, {
      organisationIds: "cavuhb,sbuhb",
    })

    expect(chosen.items[0]?.fields).toEqual({
      organisationIds: { base: "cavuhb", value: "cavuhb,sbuhb" },
    })
    expect(applyItemChanges(forCardiff, chosen.items[0])).toEqual({
      ...forCardiff,
      organisationIds: ["cavuhb", "sbuhb"],
      unknownOrganisationCodes: [],
    })
    expect(
      changedParts(chosen).flatMap((part) =>
        part.kind === "item" ? part.fields : [],
      ),
    ).toEqual(["organisationIds"])
  })

  it("is no change once the set is ticked back, and none chosen is a change (S3)", () => {
    const chosen = editItem(NO_CHANGES, undefined, forCardiff, 0, {
      organisationIds: "cavuhb,sbuhb",
    })

    expect(
      editItem(chosen, chosen.items[0], forCardiff, 0, {
        organisationIds: "cavuhb",
      }),
    ).toEqual(NO_CHANGES)
    expect(
      editItem(NO_CHANGES, undefined, forCardiff, 0, { organisationIds: "" })
        .items[0]?.fields,
    ).toEqual({ organisationIds: { base: "cavuhb", value: "" } })
  })

  it("is dropped by a read that finds a co-lead made the same choice, in any order (S8)", () => {
    const chosen = editItem(NO_CHANGES, undefined, forCardiff, 0, {
      organisationIds: "cavuhb,sbuhb",
      title: "For Cardiff and Swansea",
    })
    const theirs = {
      ...forCardiff,
      organisationIds: ["sbuhb", "cavuhb"],
      unknownOrganisationCodes: [],
    }

    expect(reconcileItems(chosen, [theirs]).items).toEqual([
      {
        item: theirs,
        position: 0,
        fields: {
          title: { base: "For Cardiff", value: "For Cardiff and Swansea" },
        },
      },
    ])
  })

  it("keeps an edit made while a choice was published, whatever order the read gives the set in", () => {
    const loaded = { ...forCardiff, id: null, unknownOrganisationCodes: [] }
    const chosen = editItem(NO_CHANGES, undefined, loaded, 0, {
      organisationIds: "phw,sbuhb",
    })
    const [sent] = chosen.items
    const meanwhile = editItem(chosen, sent, loaded, 0, { title: "Renamed" })
    const published = settlePublished(meanwhile, chosen)
    // As the Google adapter reads it: the list's order, with the ID the publish wrote.
    const read = {
      ...loaded,
      id: "newidxxx",
      organisationIds: ["sbuhb", "phw"],
    }

    expect(matchItemChanges([read], published).size).toBe(1)
    const [kept] = reconcileItems(published, [read]).items
    expect(kept?.item.id).toBe("newidxxx")
    expect(kept?.fields).toEqual({
      title: { base: "For Cardiff", value: "Renamed" },
    })
  })
})

describe("a change of tags (STY-037)", () => {
  const tagged = (...tags: string[]) =>
    tags.map((en) => ({ id: null, en, cy: "" }))
  const booking = createTestRoadmapItem("Online booking", {
    id: "bookingx",
    tags: tagged("Patients", "Video consultations"),
  })
  const BASE = "Patients, Video consultations"

  it("shows the pending tags in order, in English alone, among the changed fields (S2, S6)", () => {
    const retagged = editItem(NO_CHANGES, undefined, booking, 0, {
      tags: "Patients, Video appointments, Carers",
    })

    expect(retagged.items[0]?.fields).toEqual({
      tags: { base: BASE, value: "Patients, Video appointments, Carers" },
    })
    expect(applyItemChanges(booking, retagged.items[0])).toEqual({
      ...booking,
      tags: tagged("Patients", "Video appointments", "Carers"),
    })
    expect(
      changedParts(retagged).flatMap((part) =>
        part.kind === "item" ? part.fields : [],
      ),
    ).toEqual(["tags"])
  })

  it("is no change once the tags are as they were, and no tags is a change (S5, S9)", () => {
    const retagged = editItem(NO_CHANGES, undefined, booking, 0, {
      tags: "Patients",
    })

    expect(
      editItem(retagged, retagged.items[0], booking, 0, { tags: BASE }),
    ).toEqual(NO_CHANGES)
    const none = editItem(NO_CHANGES, undefined, booking, 0, { tags: "" })
    expect(none.items[0]?.fields).toEqual({ tags: { base: BASE, value: "" } })
    expect(applyItemChanges(booking, none.items[0]).tags).toEqual([])
  })

  it("is dropped by a read that finds a co-lead wrote the same tags in the same order, and kept for another order (S13)", () => {
    const retagged = editItem(NO_CHANGES, undefined, booking, 0, {
      tags: "Patients, Carers",
      title: "Booking online",
    })
    const same = { ...booking, tags: tagged("Patients", "Carers") }
    const reordered = { ...booking, tags: tagged("Carers", "Patients") }

    expect(reconcileItems(retagged, [same]).items).toEqual([
      {
        item: same,
        position: 0,
        fields: { title: { base: "Online booking", value: "Booking online" } },
      },
    ])
    expect(reconcileItems(retagged, [reordered])).toBe(retagged)
  })

  it("takes the read's Welsh tags with the tags a read already holds", () => {
    const retagged = editItem(NO_CHANGES, undefined, booking, 0, {
      tags: "Patients",
      title: "Booking online",
    })
    const theirs = {
      ...booking,
      tags: [{ id: null, en: "Patients", cy: "Cleifion" }],
      hasWelshTags: true,
    }

    expect(reconcileItems(retagged, [theirs]).items[0]?.item).toEqual(theirs)
  })
})

describe("tags known by their IDs (STY-155 S1)", () => {
  const PATIENTS = "0190f1c2-0000-7000-8000-000000000001"
  const VIDEO = "0190f1c2-0000-7000-8000-000000000002"
  const CARERS = "0190f1c2-0000-7000-8000-000000000003"
  const booking = createTestRoadmapItem("Online booking", {
    id: "0190f1c2-0000-7000-8000-0000000000aa",
    tags: [
      { id: PATIENTS, en: "Patients", cy: "Cleifion" },
      { id: VIDEO, en: "Video consultations", cy: "" },
    ],
  })

  it("keeps the item as loaded, each tag with its ID, under an edit", () => {
    const retagged = editItem(NO_CHANGES, undefined, booking, 0, {
      tags: "Carers, Patients",
    })

    expect(retagged.items[0]?.item).toBe(booking)
  })

  it("shows a pending tag the item holds as it holds it, and one typed new with no ID", () => {
    const retagged = editItem(NO_CHANGES, undefined, booking, 0, {
      tags: "Carers, Patients",
    })

    expect(applyItemChanges(booking, retagged.items[0]).tags).toEqual([
      { id: null, en: "Carers", cy: "" },
      { id: PATIENTS, en: "Patients", cy: "Cleifion" },
    ])
  })

  it("takes a read's tags, with their IDs, once it holds the pending tags", () => {
    const retagged = editItem(NO_CHANGES, undefined, booking, 0, {
      tags: "Carers",
      title: "Booking online",
    })
    const theirs = {
      ...booking,
      tags: [{ id: CARERS, en: "Carers", cy: "" }],
    }

    expect(reconcileItems(retagged, [theirs]).items[0]?.item.tags).toEqual([
      { id: CARERS, en: "Carers", cy: "" },
    ])
  })

  it("bases a later edit, pending once a publish settles, on the tags read back, each with its ID (STY-149)", () => {
    const sent = editItem(NO_CHANGES, undefined, booking, 0, {
      tags: "Patients, Carers",
    })
    const later = editItem(sent, sent.items[0], booking, 0, {
      tags: "Patients, Staff",
    })
    const theirs = {
      ...booking,
      tags: [
        { id: CARERS, en: "Carers", cy: "" },
        { id: PATIENTS, en: "Patients", cy: "Cleifion" },
      ],
    }

    expect(settleReadBack(later, sent, [theirs]).items).toEqual([
      {
        item: theirs,
        position: 0,
        fields: {
          tags: { base: "Carers, Patients", value: "Patients, Staff" },
        },
      },
    ])
  })

  it("is dropped by a read whose tags hold the pending ones, in the API's order and case (STY-149)", () => {
    const retagged = editItem(NO_CHANGES, undefined, booking, 0, {
      tags: "Patients, Carers",
      title: "Booking online",
    })
    const theirs = {
      ...booking,
      tags: [
        { id: CARERS, en: "carers", cy: "" },
        { id: PATIENTS, en: "Patients", cy: "Cleifion" },
      ],
    }

    expect(reconcileItems(retagged, [theirs]).items).toEqual([
      {
        item: theirs,
        position: 0,
        fields: {
          title: { base: "Online booking", value: "Booking online" },
        },
      },
    ])
  })
})

describe("a change of details (STY-039)", () => {
  const detailed = (...lines: [string, number][]) => ({
    en: lines.map(([text, level]) => ({ text, level })),
    cy: [],
  })
  const video = createTestRoadmapItem("Video appointments", {
    id: "videoxxx",
    details: detailed(["Follow-up appointments", 0], ["Dermatology", 1]),
  })
  const BASE = "Follow-up appointments\n- Dermatology"
  const MINE = "Follow-up appointments\n- Dermatology\n-- Adult clinics first"

  it("shows the pending details in order, each at its level, in English alone, among the changed fields (S2, S3)", () => {
    const changed = editItem(NO_CHANGES, undefined, video, 0, { details: MINE })

    expect(changed.items[0]?.fields).toEqual({
      details: { base: BASE, value: MINE },
    })
    expect(applyItemChanges(video, changed.items[0])).toEqual({
      ...video,
      details: detailed(
        ["Follow-up appointments", 0],
        ["Dermatology", 1],
        ["Adult clinics first", 2],
      ),
    })
    expect(
      changedParts(changed).flatMap((part) =>
        part.kind === "item" ? part.fields : [],
      ),
    ).toEqual(["details"])
  })

  it("is no change once the details are as they were, and no details is a change (S6, S11)", () => {
    const changed = editItem(NO_CHANGES, undefined, video, 0, { details: MINE })

    expect(
      editItem(changed, changed.items[0], video, 0, { details: BASE }),
    ).toEqual(NO_CHANGES)
    const none = editItem(NO_CHANGES, undefined, video, 0, { details: "" })
    expect(none.items[0]?.fields).toEqual({
      details: { base: BASE, value: "" },
    })
    expect(applyItemChanges(video, none.items[0]).details).toEqual({
      en: [],
      cy: [],
    })
  })

  it("keeps the item's Welsh details, as they were, when its English ones change (STY-151 S1)", () => {
    const WELSH = [
      { text: "Apwyntiadau dilynol", level: 0 },
      { text: "Pob clinig", level: 1 },
      { text: "Dermatoleg", level: 2 },
    ]
    const bilingual = { ...video, details: { ...video.details, cy: WELSH } }
    const changed = editItem(NO_CHANGES, undefined, bilingual, 0, {
      details: MINE,
    })

    expect(applyItemChanges(bilingual, changed.items[0]).details).toEqual({
      en: detailed(
        ["Follow-up appointments", 0],
        ["Dermatology", 1],
        ["Adult clinics first", 2],
      ).en,
      cy: WELSH,
    })
  })

  it("is no change for details written another way that show as the same list (S20)", () => {
    const written = {
      ...video,
      details: detailed(["One", 1], ["Two", 3], ["-5 degrees", 1]),
    }

    expect(
      editItem(NO_CHANGES, undefined, written, 0, {
        details: "One\n- Two\n5 degrees",
      }),
    ).toEqual(NO_CHANGES)
  })

  it("is dropped by a read that finds a co-lead wrote the same list, however its hyphens, and kept for another (S15)", () => {
    const changed = editItem(NO_CHANGES, undefined, video, 0, {
      details: MINE,
      title: "Video calls",
    })
    const same = {
      ...video,
      details: detailed(
        ["Follow-up appointments", 1],
        ["Dermatology", 2],
        ["Adult clinics first", 3],
      ),
    }
    const other = {
      ...video,
      details: detailed(["Follow-up appointments", 0], ["Diabetes", 1]),
    }

    expect(reconcileItems(changed, [same]).items).toEqual([
      {
        item: same,
        position: 0,
        fields: {
          title: { base: "Video appointments", value: "Video calls" },
        },
      },
    ])
    expect(reconcileItems(changed, [other])).toBe(changed)
  })

  it("takes the read's Welsh details with the details a read already holds", () => {
    const changed = editItem(NO_CHANGES, undefined, video, 0, {
      details: "Follow-up appointments",
      title: "Video calls",
    })
    const theirs = {
      ...video,
      details: {
        en: [{ text: "Follow-up appointments", level: 0 }],
        cy: [{ text: "Apwyntiadau dilynol", level: 0 }],
      },
      hasWelshDetails: true,
    }

    expect(reconcileItems(changed, [theirs]).items[0]?.item).toEqual(theirs)
  })
})
