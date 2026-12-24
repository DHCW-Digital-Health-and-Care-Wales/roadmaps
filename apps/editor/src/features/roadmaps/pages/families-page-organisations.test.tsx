import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { ApiSession, TenantMembership } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Organisation } from "@/domain/roadmap/organisation"
import {
  organisationInputOf,
  type NewOrganisationOutcome,
  type OrganisationChangeOutcome,
} from "@/domain/roadmap/organisation-changes"
import type {
  ListEntryUsage,
  TenantListsAdminRepository,
} from "@/domain/roadmap/tenant-lists-admin-repository"
import { TEST_ORGANISATIONS } from "@/domain/roadmap/testing/test-organisations"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { AppError } from "@/lib/errors"
import { TABLET_WIDTH } from "@/lib/use-media-query"
import { connected } from "@/test/connected-state"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { marked } from "../testing/marked"
import { expectOpeningFocus } from "../testing/opening-focus"
import { expectWriteHold } from "../testing/write-hold"

// The shared lists page's Organisations tab (STY-246, STY-275). What a write's hook and the
// panel share with the other lists, a session's end included, is tested once, beside each.

const [PHW, NATIONAL, SWANSEA] = ["phw", "national", "sbuhb"].map(
  (id) =>
    TEST_ORGANISATIONS.find((each) => each.id === id) ??
    expect.fail(`No ${id}`),
) as [Organisation, Organisation, Organisation]
const DENTAL: Organisation = {
  id: "dental",
  name: { en: "Dental Wales", cy: "" },
  shortName: { en: "Dental", cy: "" },
  abbreviation: null,
  national: false,
}
// In neither language's order.
const ORGANISATIONS = [SWANSEA, PHW, DENTAL, NATIONAL]

function roadmap(id: string, title: string, published: boolean) {
  // Kept under a UUID that its slug doesn't give away.
  return createTestRoadmap(id, title, {
    itemsLocation: `uuid-of-${id}`,
    published,
  })
}
const ROADMAPS = [
  roadmap("winter", "Winter Pressures", true),
  roadmap("audit", "Audit", false),
]
const forPhw = (title: string) =>
  createTestRoadmapItem(title, { organisationIds: [PHW.id] })
/** Three items for Public Health Wales, two of them on the published roadmap. */
const ITEMS = {
  winter: [
    forPhw("Flu clinics"),
    forPhw("Vaccines"),
    createTestRoadmapItem("Beds"),
  ],
  audit: [forPhw("Survey")],
}

const membership =
  createTestApiSession().memberships[0] ?? expect.fail("No DHCW membership")

/** A member of DHCW, and of Cwm Aur, with `permissions`. */
function sessionWith(permissions: TenantMembership["permissions"]): ApiSession {
  return createTestApiSession({
    memberships: ["dhcw", "cwm-aur"].map((tenantSlug) => ({
      ...membership,
      tenantId: `id-of-${tenantSlug}`,
      tenantSlug,
      permissions,
    })),
  })
}
const ADMIN = sessionWith(["roadmaps:create", "lists:edit", "tags:edit"])
const PRODUCT_LEAD = sessionWith(["roadmaps:create", "roadmaps:edit"])
const VIEWER = sessionWith([])

function main() {
  return within(screen.getByRole("main"))
}

function dialog() {
  return within(screen.getByRole("dialog"))
}

/** An input of the open form, by its pair and language. */
function input(
  pair: "Full name" | "Short name" | "Abbreviation (optional)",
  language: "English" | "Welsh (optional)" = "English",
) {
  return within(dialog().getByRole("group", { name: pair })).getByRole(
    "textbox",
    { name: language },
  )
}

/** The organisations table's cells as read, a row each, its header first. */
function rows() {
  return main()
    .getAllByRole("row")
    .map((row) => [...row.children].map((cell) => cell.textContent))
}

/** The page's own notice, once the panel, which hides the page, has closed. */
async function findNotice(role: "status" | "alert") {
  return within(await screen.findByRole("main")).findByRole(role)
}

const ADD = /^(Add an organisation|Ychwanegu sefydliad)$/

interface PageOptions {
  session?: ApiSession
  language?: "en" | "cy"
  organisations?: Organisation[]
  /** In place of the in-memory repository's, whose list they share. */
  admin?: Partial<TenantListsAdminRepository>
}

/** The Organisations tab in API mode, by default for an Admin, and its writes. */
async function renderOrganisations({
  session = ADMIN,
  language = "en",
  organisations = ORGANISATIONS,
  admin = {},
}: PageOptions = {}) {
  const user = userEvent.setup()
  const repository = createInMemoryRoadmapRepository(ROADMAPS, ITEMS, {
    organisations,
  })
  const listsAdmin = { ...repository.listsAdmin, ...admin }
  const added = vi.spyOn(listsAdmin, "addOrganisation")
  const changed = vi.spyOn(listsAdmin, "changeOrganisation")
  const rendered = await renderWithProviders({
    authMode: "api",
    authState: apiConnected(session),
    path: "/dhcw/families",
    repository,
    listsAdminRepositoryFor: () => listsAdmin,
    language,
  })
  await user.click(
    await main().findByRole("tab", { name: /^(Organisations|Sefydliadau)/ }),
  )

  const openPanel = async (name: string | RegExp = ADD) => {
    await user.click(main().getByRole("button", { name }))
    await expectOpeningFocus(() => input("Full name"))
  }
  const fill = async (box: HTMLElement, text: string) => {
    await user.clear(box)
    await user.click(box)
    await user.paste(text)
  }
  const press = (name: string) =>
    user.click(dialog().getByRole("button", { name }))
  /** Fills in a new organisation, by default one that nothing refuses, and submits it. */
  const add = async (abbreviation?: { en: string; cy: string }) => {
    await openPanel()
    await fill(input("Full name"), "Eye Care Wales")
    await fill(input("Short name"), "Eye Care")
    if (abbreviation) {
      await fill(input("Abbreviation (optional)"), abbreviation.en)
      await fill(
        input("Abbreviation (optional)", "Welsh (optional)"),
        abbreviation.cy,
      )
    }
    await press("Add organisation")
  }
  /** Changes Public Health Wales's English short name, as far as what uses it. */
  const change = async (shortName = "Public Health") => {
    await openPanel("Change Public Health Wales")
    await fill(input("Short name"), shortName)
    await press("Save changes")
  }
  const confirm = async () =>
    user.click(
      await screen.findByRole("button", { name: "Change organisation" }),
    )
  return {
    ...rendered,
    repository,
    user,
    added,
    changed,
    openPanel,
    fill,
    press,
    add,
    change,
    confirm,
  }
}

describe("The Organisations list (STY-246 S1, D12, STY-275 S3)", () => {
  const TABLES = {
    en: {
      rows: [
        ["Full name", "Short name", "Abbreviation", "Actions"],
        [
          "All Wales (national) NationalWelsh: Cymru gyfan (cenedlaethol)",
          "All WalesWelsh: Cymru gyfan",
          "—None",
          "Change All Wales (national)",
        ],
        [
          "Dental Wales No Welsh name",
          "Dental",
          "—None",
          "Change Dental Wales",
        ],
        [
          "Public Health Wales Welsh: Iechyd Cyhoeddus Cymru",
          "Public Health WalesWelsh: Iechyd Cyhoeddus Cymru",
          "PHWWelsh: ICC",
          "Change Public Health Wales",
        ],
        [
          "Swansea Bay University Health Board Welsh: Bwrdd Iechyd Prifysgol Bae Abertawe",
          "Swansea BayWelsh: Bae Abertawe",
          "SBUHB",
          "Change Swansea Bay University Health Board",
        ],
      ],
      languages: [
        "cy: Cymru gyfan (cenedlaethol)",
        "cy: Cymru gyfan",
        "cy: Iechyd Cyhoeddus Cymru",
        "cy: Iechyd Cyhoeddus Cymru",
        "cy: ICC",
        "cy: Bwrdd Iechyd Prifysgol Bae Abertawe",
        "cy: Bae Abertawe",
      ],
    },
    cy: {
      rows: [
        ["Enw llawn", "Enw byr", "Talfyriad", "Camau gweithredu"],
        [
          "Cymru gyfan (cenedlaethol) CenedlaetholSaesneg: All Wales (national)",
          "Cymru gyfanSaesneg: All Wales",
          "—Dim",
          "Newid Cymru gyfan (cenedlaethol)",
        ],
        [
          "Bwrdd Iechyd Prifysgol Bae Abertawe Saesneg: Swansea Bay University Health Board",
          "Bae AbertaweSaesneg: Swansea Bay",
          "SBUHB",
          "Newid Bwrdd Iechyd Prifysgol Bae Abertawe",
        ],
        [
          "Dental Wales Dim enw Cymraeg",
          "Dental",
          "—Dim",
          "Newid Dental Wales",
        ],
        [
          "Iechyd Cyhoeddus Cymru Saesneg: Public Health Wales",
          "Iechyd Cyhoeddus CymruSaesneg: Public Health Wales",
          "ICCSaesneg: PHW",
          "Newid Iechyd Cyhoeddus Cymru",
        ],
      ],
      languages: [
        "en: All Wales (national)",
        "en: All Wales",
        "en: Swansea Bay University Health Board",
        "en: Swansea Bay",
        "en: SBUHB",
        "en: Dental Wales",
        "en: Dental",
        "en: Public Health Wales",
        "en: Public Health Wales",
        "en: PHW",
      ],
    },
  } as const

  it.each(["en", "cy"] as const)(
    "gives an Admin all each holds as a table, in %s, the other language under it, and its Change",
    async (language) => {
      matchMediaQueries(TABLET_WIDTH)
      await renderOrganisations({ language })

      expect(rows()).toEqual(TABLES[language].rows)
      expect(main().getAllByRole("rowheader")).toHaveLength(4)
      expect(marked(main().getByRole("table"))).toEqual(
        TABLES[language].languages,
      )
    },
  )

  it("gives the same on a phone's cards, leaving out an abbreviation there isn't", async () => {
    await renderOrganisations()
    const [[, shortName, abbreviation], ...entries] = TABLES.en.rows

    expect(main().queryByRole("table")).toBeNull()
    const list = main().getByRole("list", { name: "Organisations" })
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(
      entries.map(
        ([full, short, abbreviated, change]) =>
          `${full}${shortName}${short}${
            abbreviated.startsWith("—") ? "" : `${abbreviation}${abbreviated}`
          }${change}`,
      ),
    )
    expect(marked(list)).toEqual(TABLES.en.languages)
  })

  it.each([
    ["a Product Lead", PRODUCT_LEAD, "en"],
    ["a Viewer", VIEWER, "cy"],
  ] as const)(
    "gives %s the organisations alone, saying only admins can change them (S3)",
    async (_name, session, language) => {
      matchMediaQueries(TABLET_WIDTH)
      await renderOrganisations({ session, language })

      expect(rows().map((cells) => cells.length)).toEqual([3, 3, 3, 3, 3])
      expect(
        main().queryByRole("button", {
          name: /sefydliad|organisation|^(Change|Newid)/i,
        }),
      ).toBeNull()
      expect(
        main().getByText(
          language === "en"
            ? "Only admins can add or change organisations."
            : "Dim ond gweinyddwyr sy'n gallu ychwanegu neu newid sefydliadau.",
        ),
      ).toBeInTheDocument()
    },
  )

  it("offers Add where none are listed yet, with no note", async () => {
    const { add } = await renderOrganisations({ organisations: [] })
    expect(main().getByText("No organisations are listed.")).toBeInTheDocument()
    expect(main().queryByText(/^Only admins/)).toBeNull()

    await add()
    await findNotice("status")
    expect(main().getAllByRole("listitem")).toHaveLength(1)
  })
})

describe("The Organisations tab in Google Sheets mode (STY-246 S3)", () => {
  // Google Sheets mode has no roles, so everyone holds every permission there.
  it("offers nothing to add or change, though everyone may edit the families", async () => {
    matchMediaQueries(TABLET_WIDTH)
    const user = userEvent.setup()
    await renderWithProviders({
      path: "/families",
      authState: connected,
      repository: createInMemoryRoadmapRepository(
        [],
        {},
        { organisations: ORGANISATIONS },
      ),
    })
    expect(
      await main().findByRole("button", { name: "Add a family" }),
    ).toBeEnabled()
    await user.click(main().getByRole("tab", { name: /^Organisations/ }))

    const section = within(
      main().getByRole("region", { name: "Organisations" }),
    )
    expect(
      section.getByText("Organisations can't be changed here yet."),
    ).toBeInTheDocument()
    for (const role of ["button", "textbox", "checkbox"]) {
      expect(section.queryByRole(role)).toBeNull()
    }
    expect(section.getAllByRole("rowheader")).toHaveLength(4)
  })
})

describe("Adding an organisation (STY-246 S1)", () => {
  beforeEach(() => {
    matchMediaQueries(TABLET_WIDTH)
  })

  it("adds all it holds, shows it in its place and says so, with focus on the notice", async () => {
    const { user, added, openPanel, fill, press } = await renderOrganisations()
    await openPanel()
    await fill(input("Full name"), " Eye  Care Wales ")
    await fill(input("Full name", "Welsh (optional)"), "Gofal Llygaid Cymru")
    await fill(input("Short name"), "Eye Care")
    await fill(input("Short name", "Welsh (optional)"), "Gofal Llygaid")
    await fill(input("Abbreviation (optional)"), "ECW")
    await fill(input("Abbreviation (optional)", "Welsh (optional)"), "GLC")
    const national = dialog().getByRole("checkbox", {
      name: "National organisation",
    })
    expect(national).toHaveAccessibleDescription(
      "Listed first here, and under “All of Wales” in the public site's filter unless the site already gives it another group.",
    )
    await user.click(national)
    await press("Add organisation")

    const notice = await findNotice("status")
    expect(notice).toHaveTextContent("Eye Care Wales added")
    await waitFor(() => {
      expect(notice).toHaveFocus()
    })
    expect(added).toHaveBeenCalledWith({
      name: { en: "Eye Care Wales", cy: "Gofal Llygaid Cymru" },
      shortName: { en: "Eye Care", cy: "Gofal Llygaid" },
      abbreviation: { en: "ECW", cy: "GLC" },
      national: true,
    })
    // Among the national ones, which come first.
    expect(rows()[2]).toEqual([
      "Eye Care Wales NationalWelsh: Gofal Llygaid Cymru",
      "Eye CareWelsh: Gofal Llygaid",
      "ECWWelsh: GLC",
      "Change Eye Care Wales",
    ])
  })

  it("says what is wrong with each text, focusing the first, and sends nothing", async () => {
    const { added, openPanel, fill, press } = await renderOrganisations()
    await openPanel()
    await fill(input("Full name", "Welsh (optional)"), "a".repeat(301))
    await fill(input("Short name", "Welsh (optional)"), "Go\u200bfal")
    await fill(input("Abbreviation (optional)", "Welsh (optional)"), "GLC")
    await press("Add organisation")

    for (const [box, error] of [
      [input("Full name"), "Enter a full name"],
      [input("Full name", "Welsh (optional)"), "Use 300 characters or fewer"],
      [input("Short name"), "Enter a short name"],
      [
        input("Short name", "Welsh (optional)"),
        "This has a hidden character. Clear it and type it again.",
      ],
      [
        input("Abbreviation (optional)"),
        "Enter an English abbreviation too, or clear the Welsh one",
      ],
    ] as const) {
      expect(box).toHaveAccessibleDescription(`Error: ${error}`)
    }
    expect(input("Full name")).toHaveFocus()

    await fill(input("Full name"), "dental wales")
    await fill(input("Abbreviation (optional)"), "phw")
    await press("Add organisation")
    expect(input("Full name")).toHaveAccessibleDescription(
      "Error: This name is already in use. Choose another.",
    )
    expect(input("Abbreviation (optional)")).toHaveAccessibleDescription(
      "Error: This abbreviation is already in use. Choose another.",
    )
    expect(added).not.toHaveBeenCalled()
  })

  it.each<
    [
      string,
      NewOrganisationOutcome,
      { en: string; cy: string } | undefined,
      Parameters<typeof input>,
    ]
  >([
    ["the name", { status: "name-taken" }, undefined, ["Full name"]],
    [
      "the Welsh abbreviation",
      { status: "abbreviation-taken", language: "cy" },
      { en: "ECW", cy: "GLC" },
      ["Abbreviation (optional)", "Welsh (optional)"],
    ],
    [
      "the English abbreviation, which the Welsh screens show for want of a Welsh one",
      { status: "abbreviation-taken", language: "cy" },
      { en: "ECW", cy: "" },
      ["Abbreviation (optional)"],
    ],
  ])(
    "keeps the form, focusing %s, when the API finds it in use, as by a retired organisation",
    async (_what, outcome, abbreviation, at) => {
      const { add } = await renderOrganisations({
        admin: { addOrganisation: () => Promise.resolve(outcome) },
      })
      await add(abbreviation)

      await waitFor(() => {
        expect(input(...at)).toHaveFocus()
      })
      expect(input(...at)).toHaveAccessibleDescription(
        /^Error: This (name|abbreviation) is already in use\. Choose another\.$/,
      )
      expect(input("Short name")).toHaveValue("Eye Care")
    },
  )

  it("keeps the form at the tenant's limit, saying who to ask (CHO-082 D6)", async () => {
    const { add } = await renderOrganisations({
      admin: {
        addOrganisation: () => Promise.resolve({ status: "limit-reached" }),
      },
    })
    await add()

    const notice = await screen.findByRole("alert")
    expect(notice).toHaveTextContent("The list of organisations is full")
    expect(notice).toHaveTextContent(
      "contact Digital Health and Care Wales support",
    )
    expect(input("Full name")).toHaveValue("Eye Care Wales")
    expect(input("Full name")).not.toBeInvalid()
  })
})

describe("Changing an organisation (STY-275 S2)", () => {
  beforeEach(() => {
    matchMediaQueries(TABLET_WIDTH)
  })

  const NEW_PHW = {
    name: { en: "Public Health Wales Trust", cy: PHW.name.cy },
    shortName: { en: "Public Health", cy: "" },
    abbreviation: { en: "", cy: "" },
    national: true,
  }

  it("shows what changes and the items on the roadmaps it affects, then changes it, saying when the public site shows it", async () => {
    const { user, changed, openPanel, fill, press, confirm } =
      await renderOrganisations()
    await openPanel("Change Public Health Wales")
    expect(input("Abbreviation (optional)", "Welsh (optional)")).toHaveValue(
      "ICC",
    )
    await fill(input("Full name"), NEW_PHW.name.en)
    await fill(input("Short name"), NEW_PHW.shortName.en)
    await user.clear(input("Short name", "Welsh (optional)"))
    await user.clear(input("Abbreviation (optional)"))
    await user.clear(input("Abbreviation (optional)", "Welsh (optional)"))
    await user.click(
      dialog().getByRole("checkbox", { name: "National organisation" }),
    )
    await press("Save changes")

    const confirmation = await screen.findByRole("dialog", {
      name: "Change Public Health Wales on its roadmaps?",
    })
    const changes = within(confirmation).getAllByRole("definition")
    expect(changes.map(({ textContent }) => textContent)).toEqual([
      "Public Health Wales changes to Public Health Wales Trust",
      "Public Health Wales changes to Public Health",
      "Iechyd Cyhoeddus Cymru changes to None",
      "PHW changes to None",
      "ICC changes to None",
      "No changes to Yes",
    ])
    expect(
      within(confirmation)
        .getAllByRole("term")
        .map(({ textContent }) => textContent),
    ).toEqual([
      "Full name enEnglish",
      "Short name enEnglish",
      "Short name cyWelsh",
      "Abbreviation enEnglish",
      "Abbreviation cyWelsh",
      "National organisation",
    ])
    const published = within(confirmation).getByRole("region", {
      name: "Published roadmaps",
    })
    expect(within(published).getByRole("listitem")).toHaveTextContent(
      /^Winter Pressures$/,
    )
    expect(
      within(
        within(confirmation).getByRole("region", {
          name: "In shared drafts only",
        }),
      ).getByRole("listitem"),
    ).toHaveTextContent(/^Audit$/)
    // Over the roadmaps, so a long list never pushes them out of sight.
    for (const said of [
      "Published versions: 2 items on 1 roadmap",
      "Shared drafts: 3 items on 2 roadmaps",
      "Published roadmaps show the change on the public site after its next update.",
      "This doesn't count private edits that haven't been saved to a shared draft.",
    ]) {
      expect(
        within(confirmation).getByText(said).compareDocumentPosition(published),
      ).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    }
    expect(changed).not.toHaveBeenCalled()

    await confirm()
    const notice = await findNotice("status")
    expect(notice).toHaveTextContent(
      "Public Health Wales Trust changed. The public site shows it after its next update.",
    )
    await waitFor(() => {
      expect(notice).toHaveFocus()
    })
    expect(changed).toHaveBeenCalledWith({ organisation: PHW, input: NEW_PHW })
    // Among the national ones, which come first.
    expect(rows()[2]).toEqual([
      "Public Health Wales Trust NationalWelsh: Iechyd Cyhoeddus Cymru",
      "Public Health",
      "—None",
      "Change Public Health Wales Trust",
    ])
  })

  it("puts a roadmap by the ids the API gives, says which left the shared draft, and counts any it can't name", async () => {
    const { change } = await renderOrganisations({
      admin: {
        getOrganisationUsage: () =>
          Promise.resolve({
            draftRoadmapIds: ["uuid-of-audit", "uuid-of-x"],
            // A slug is never an id.
            publishedRoadmapIds: ["uuid-of-winter", "audit", "uuid-of-y"],
            itemCounts: { drafts: 2, published: 1200 },
          }),
      },
    })
    await change()

    const listed = async (name: string) =>
      within(await screen.findByRole("region", { name }))
        .getAllByRole("listitem")
        .map((item) => item.textContent)
    expect(await listed("Published roadmaps")).toEqual([
      "Winter Pressures (no longer in its shared draft)",
      "+ 2 other roadmaps",
    ])
    expect(await listed("In shared drafts only")).toEqual([
      "Audit",
      "+ 1 other roadmap",
    ])
    expect(
      dialog().getByText("Published versions: 1,200 items on 3 roadmaps"),
    ).toBeInTheDocument()
  })

  it("isn't said to be public when only shared drafts use it", async () => {
    const { change, confirm } = await renderOrganisations({
      admin: {
        getOrganisationUsage: () =>
          Promise.resolve({
            draftRoadmapIds: ["uuid-of-winter"],
            publishedRoadmapIds: [],
            itemCounts: { drafts: 1, published: 0 },
          }),
      },
    })
    await change()

    expect(
      await screen.findByText(
        "No published version uses this organisation, so the public site won't change.",
      ),
    ).toBeInTheDocument()
    expect(dialog().queryByText(/^Published versions/)).toBeNull()
    await confirm()
    expect((await findNotice("status")).textContent).toBe(
      "Public Health Wales changed",
    )
  })

  it("saves straight away when nothing uses it", async () => {
    const { changed, openPanel, fill, press } = await renderOrganisations()
    await openPanel("Change Dental Wales")
    await fill(input("Abbreviation (optional)"), "DW")
    await press("Save changes")

    expect(await findNotice("status")).toHaveTextContent("Dental Wales changed")
    expect(changed).toHaveBeenCalledWith({
      organisation: DENTAL,
      input: {
        ...organisationInputOf(DENTAL),
        abbreviation: { en: "DW", cy: "" },
      },
    })
  })

  it("closes with nothing sent when nothing changed, and focus back on its button", async () => {
    const { changed, openPanel, press } = await renderOrganisations()
    await openPanel("Change Dental Wales")
    await press("Save changes")

    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Change Dental Wales" }),
      ).toHaveFocus()
    })
    expect(changed).not.toHaveBeenCalled()
  })

  it("previews it, and mentions a short name another uses but never its own, whatever its new name", async () => {
    const { openPanel, fill } = await renderOrganisations()
    await openPanel("Change Public Health Wales")
    expect(
      dialog().getByText("Display preview").parentElement,
    ).toHaveTextContent("Public Health Wales (PHW)")
    const hint = within(
      dialog().getByRole("group", { name: "Short name" }),
    ).getByRole("status")

    await fill(input("Full name"), "Public Health Wales Trust")
    expect(hint).toBeEmptyDOMElement()
    await fill(input("Short name"), "dental")
    expect(hint).toHaveTextContent(/^Another organisation uses this short name/)
  })

  it("says a full name or an abbreviation another has is in use, and reads nothing", async () => {
    const getOrganisationUsage = vi.fn()
    const { openPanel, fill, press } = await renderOrganisations({
      admin: { getOrganisationUsage },
    })
    await openPanel("Change Public Health Wales")
    await fill(input("Full name"), "dental wales")
    await fill(input("Abbreviation (optional)"), "sbuhb")
    await press("Save changes")

    expect(input("Full name")).toHaveAccessibleDescription(
      "Error: This name is already in use. Choose another.",
    )
    expect(input("Full name")).toHaveFocus()
    expect(input("Abbreviation (optional)")).toHaveAccessibleDescription(
      "Error: This abbreviation is already in use. Choose another.",
    )
    expect(getOrganisationUsage).not.toHaveBeenCalled()
  })

  it.each<
    [string, OrganisationChangeOutcome, Parameters<typeof input>, string]
  >([
    ["name", { status: "name-taken" }, ["Full name"], "name"],
    [
      "Welsh abbreviation",
      { status: "abbreviation-taken", language: "cy" },
      ["Abbreviation (optional)", "Welsh (optional)"],
      "abbreviation",
    ],
  ])(
    "returns to the form, focusing the %s, when the API finds it in use",
    async (_what, outcome, at, said) => {
      const { change, confirm } = await renderOrganisations({
        admin: { changeOrganisation: () => Promise.resolve(outcome) },
      })
      await change()
      await confirm()

      await waitFor(() => {
        expect(input(...at)).toHaveFocus()
      })
      expect(input(...at)).toHaveAccessibleDescription(
        `Error: This ${said} is already in use. Choose another.`,
      )
      expect(input("Short name")).toHaveValue("Public Health")
    },
  )

  it("asks which to keep of each text someone else changed, then saves against theirs", async () => {
    const { repository, user, changed, openPanel, fill, press, confirm } =
      await renderOrganisations()
    await openPanel("Change Public Health Wales")
    await fill(input("Full name"), "Health Protection Wales")
    await fill(input("Short name", "Welsh (optional)"), "Iechyd y Cyhoedd")
    await fill(input("Abbreviation (optional)"), "HPW")
    await press("Save changes")
    await screen.findByRole("button", { name: "Change organisation" })
    const theirs = {
      ...organisationInputOf(PHW),
      name: { en: "Public Health Trust", cy: "Ymddiriedolaeth" },
      shortName: { en: "PH Trust", cy: "" },
      abbreviation: { en: "", cy: "" },
    }
    await repository.listsAdmin.changeOrganisation({
      organisation: PHW,
      input: theirs,
    })
    await confirm()

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Someone else has changed this organisation",
    )
    expect(
      dialog()
        .getAllByRole("definition")
        .map(({ textContent }) => textContent),
    ).toEqual([
      "enEnglishHealth Protection WalescyWelshYmddiriedolaeth",
      "enEnglishPublic Health TrustcyWelshYmddiriedolaeth",
      "enEnglishPH TrustcyWelshIechyd y Cyhoedd",
      "enEnglishPH TrustcyWelshNone",
      "enEnglishHPWcyWelshICC",
      "None",
    ])
    await press("Use theirs Full name")
    await press("Keep mine Short name")
    await press("Keep mine Abbreviation")

    // Named as it is now, not as the page read it.
    const form = await screen.findByRole("form", {
      name: "Change Public Health Trust",
    })
    expect(
      within(form)
        .getAllByRole("textbox")
        .map((box) => (box as HTMLInputElement).value),
    ).toEqual([
      "Public Health Trust",
      "Ymddiriedolaeth",
      "PH Trust",
      "Iechyd y Cyhoedd",
      "HPW",
      "ICC",
    ])

    changed.mockClear()
    await user.click(within(form).getByRole("button", { name: "Save changes" }))
    await confirm()
    await findNotice("status")
    expect(changed).toHaveBeenCalledWith({
      organisation: {
        ...PHW,
        name: theirs.name,
        shortName: theirs.shortName,
        abbreviation: null,
      },
      input: {
        ...theirs,
        shortName: { en: "PH Trust", cy: "Iechyd y Cyhoedd" },
        abbreviation: { en: "HPW", cy: "ICC" },
      },
    })
  })

  it.each<[string, OrganisationChangeOutcome["status"], string]>([
    [
      "says it is no longer listed",
      "organisation-not-found",
      "This organisation is no longer listed, so your change wasn't saved.",
    ],
    [
      "holds the app for a lost answer",
      "unconfirmed",
      "The organisation may have been saved",
    ],
  ])("closes and %s", async (_what, status, said) => {
    const { change, confirm } = await renderOrganisations({
      admin: {
        changeOrganisation: () =>
          Promise.resolve({ status } as OrganisationChangeOutcome),
      },
    })
    await change()
    await confirm()

    if (status === "unconfirmed") await expectWriteHold(said)
    else expect(await findNotice("alert")).toHaveTextContent(said)
  })

  it("gives up reading what uses it on Cancel, its late answer saving nothing", async () => {
    const { held, release, released } = holdCall<
      Parameters<TenantListsAdminRepository["getOrganisationUsage"]>,
      ListEntryUsage
    >(() => Promise.resolve({ draftRoadmapIds: [], publishedRoadmapIds: [] }))
    const { changed, change, press } = await renderOrganisations({
      admin: { getOrganisationUsage: held },
    })
    await change()
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })
    expect(input("Short name")).toHaveAttribute("readonly")
    await press("Cancel")

    expect(held.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
    await act(async () => {
      release()
      await released
    })
    expect(changed).not.toHaveBeenCalled()
  })

  it("closes, saying it is no longer listed, once the list read again has it no more", async () => {
    const { repository, change } = await renderOrganisations({
      admin: {
        getOrganisationUsage: () => {
          vi.spyOn(repository, "listOrganisations").mockResolvedValue([DENTAL])
          return Promise.reject(new AppError("not-found"))
        },
      },
    })
    await change()

    expect(await findNotice("alert")).toHaveTextContent(
      "This organisation is no longer listed, so your change wasn't saved.",
    )
  })
})

describe("What the form says as it is filled in (STY-246 D12, D13)", () => {
  /** The preview's words and what it marks as in another language. */
  function preview() {
    const box = dialog().getByText("Display preview").parentElement
    if (box === null) throw new Error("No preview")
    return {
      lines: [...box.children].slice(1).map((line) => line.textContent),
      marked: marked(box),
      box,
    }
  }
  const NOTE =
    "This is how it shows when choosing an item's organisations. Item cards show only the short name."

  it("previews the organisation's label in each language, once it has an English short name", async () => {
    const { user, openPanel, fill } = await renderOrganisations()
    await openPanel()
    await fill(input("Short name", "Welsh (optional)"), "Gofal Llygaid")
    await fill(input("Abbreviation (optional)"), "ECW")
    expect(preview().lines).toEqual([
      "Enter an English short name to see how it will show.",
    ])

    await fill(input("Short name"), " Eye  Care")
    expect(preview().lines).toEqual([
      "enEnglish Eye Care (ECW)",
      "cyWelsh Gofal Llygaid (ECW) Uses English where there's no Welsh",
      NOTE,
    ])
    // Each part says its own language, so a Welsh short name isn't read as English.
    expect(preview().marked).toContain("cy: Gofal Llygaid")

    await fill(input("Abbreviation (optional)", "Welsh (optional)"), "GLC")
    expect(preview().lines[1]).toBe("cyWelsh Gofal Llygaid (GLC)")
    expect(preview().marked).toContain("cy: GLC")

    // No abbreviation, or a Welsh one alone, which can't be saved: no brackets.
    await user.clear(input("Abbreviation (optional)"))
    expect(preview().lines.slice(0, 2)).toEqual([
      "enEnglish Eye Care",
      "cyWelsh Gofal Llygaid",
    ])

    // Said once where the two are the same, as the choice itself says it.
    await fill(input("Abbreviation (optional)"), "Eye Care")
    expect(preview().lines[0]).toBe("enEnglish Eye Care")
    // It changes with each letter, so nothing announces it.
    expect(preview().box.closest("[aria-live], [role=status]")).toBeNull()
  })

  it("mentions a short name another organisation uses, and still adds it", async () => {
    const { added, openPanel, fill, press } = await renderOrganisations()
    await openPanel()
    await fill(input("Full name"), "Dental Committee")
    const hint = within(
      dialog().getByRole("group", { name: "Short name" }),
    ).getByRole("status")
    expect(hint).toBeEmptyDOMElement()

    await fill(input("Short name"), "dental")
    expect(hint).toHaveTextContent(
      "Another organisation uses this short name. Item cards show only the short name.",
    )
    expect(input("Short name")).not.toBeInvalid()
    await press("Add organisation")

    await findNotice("status")
    expect(added).toHaveBeenCalledOnce()
  })
})

describe("The open form as the member or tenant changes (STY-246 S3, STY-275 S3)", () => {
  it("stays on a change once the role may no longer edit the lists, saying so when what uses it is refused", async () => {
    const { authClient, change } = await renderOrganisations({
      admin: {
        getOrganisationUsage: () => Promise.reject(new AppError("forbidden")),
      },
    })
    await change()

    const refused = await screen.findByRole("alert")
    expect(refused).toHaveTextContent("Couldn't change the organisation")
    expect(refused).toHaveTextContent(
      "Your role doesn't let you change organisations. Ask an admin for access.",
    )
    expect(refused).toHaveFocus()
    act(() => {
      authClient.setState(apiConnected(VIEWER))
    })
    expect(input("Short name")).toHaveValue("Public Health")
  })

  it("stays once the role may no longer edit the lists, says so when refused, and leaves focus on the heading", async () => {
    const { authClient, user, add } = await renderOrganisations({
      admin: {
        addOrganisation: () => Promise.reject(new AppError("forbidden")),
      },
    })
    await add()
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your role doesn't let you change organisations. Ask an admin for access.",
    )
    act(() => {
      authClient.setState(apiConnected(VIEWER))
    })
    expect(input("Full name")).toHaveValue("Eye Care Wales")

    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(
        main().getByRole("heading", { level: 2, name: "Organisations" }),
      ).toHaveFocus()
    })
    expect(main().queryByRole("button", { name: ADD })).toBeNull()
  })

  it("goes with the tab to another tenant, whose organisations a write still under way never locks", async () => {
    const { held, release, released } = holdCall(() =>
      Promise.resolve({ status: "unconfirmed" as const }),
    )
    const { router, user, heldState, add } = await renderOrganisations({
      admin: { addOrganisation: held },
    })
    await add()
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })

    await act(() =>
      router.navigate({
        to: "/$tenantSlug/families",
        params: { tenantSlug: "cwm-aur" },
      }),
    )
    await user.click(await main().findByRole("tab", { name: /^Organisations/ }))
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(main().getByRole("button", { name: ADD })).toBeEnabled()

    await act(async () => {
      release()
      await released
    })
    await expectWriteHold("The organisation may have been saved")
    expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
      tenantSlug: "dhcw",
      write: "organisation",
    })
  })
})
