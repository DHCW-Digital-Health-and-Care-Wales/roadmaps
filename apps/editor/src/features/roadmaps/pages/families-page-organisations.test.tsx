import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { ApiSession, TenantMembership } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { NewOrganisationOutcome } from "@/domain/roadmap/organisation-changes"
import type { TenantListsAdminRepository } from "@/domain/roadmap/tenant-lists-admin-repository"
import { TEST_ORGANISATIONS } from "@/domain/roadmap/testing/test-organisations"
import { findReconnectDialog } from "@/features/auth/testing/reconnect-dialog"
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

// The shared lists page's Organisations tab (STY-246). What a write's hook and the panel
// share with the other lists is tested once, beside each.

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
  addOrganisation?: TenantListsAdminRepository["addOrganisation"]
}

/** The Organisations tab in API mode, by default for an Admin, and its writes. */
async function renderOrganisations({
  session = ADMIN,
  language = "en",
  organisations = ORGANISATIONS,
  addOrganisation,
}: PageOptions = {}) {
  const user = userEvent.setup()
  const repository = createInMemoryRoadmapRepository([], {}, { organisations })
  const listsAdmin = {
    ...repository.listsAdmin,
    ...(addOrganisation && { addOrganisation }),
  }
  const added = vi.spyOn(listsAdmin, "addOrganisation")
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

  const openPanel = async () => {
    await user.click(main().getByRole("button", { name: ADD }))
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
  return { ...rendered, user, added, openPanel, fill, press, add }
}

describe("The Organisations list (STY-246 S1, D12)", () => {
  const TABLES = {
    en: {
      rows: [
        ["Full name", "Short name", "Abbreviation"],
        [
          "All Wales (national) NationalWelsh: Cymru gyfan (cenedlaethol)",
          "All WalesWelsh: Cymru gyfan",
          "—None",
        ],
        ["Dental Wales No Welsh name", "Dental", "—None"],
        [
          "Public Health Wales Welsh: Iechyd Cyhoeddus Cymru",
          "Public Health WalesWelsh: Iechyd Cyhoeddus Cymru",
          "PHWWelsh: ICC",
        ],
        [
          "Swansea Bay University Health Board Welsh: Bwrdd Iechyd Prifysgol Bae Abertawe",
          "Swansea BayWelsh: Bae Abertawe",
          "SBUHB",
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
        ["Enw llawn", "Enw byr", "Talfyriad"],
        [
          "Cymru gyfan (cenedlaethol) CenedlaetholSaesneg: All Wales (national)",
          "Cymru gyfanSaesneg: All Wales",
          "—Dim",
        ],
        [
          "Bwrdd Iechyd Prifysgol Bae Abertawe Saesneg: Swansea Bay University Health Board",
          "Bae AbertaweSaesneg: Swansea Bay",
          "SBUHB",
        ],
        ["Dental Wales Dim enw Cymraeg", "Dental", "—Dim"],
        [
          "Iechyd Cyhoeddus Cymru Saesneg: Public Health Wales",
          "Iechyd Cyhoeddus CymruSaesneg: Public Health Wales",
          "ICCSaesneg: PHW",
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
    "gives all each holds as a table, in %s, the other language under it",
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

  it.each(["en", "cy"] as const)(
    "gives the same on a phone's cards, in %s, leaving out an abbreviation there isn't",
    async (language) => {
      await renderOrganisations({ language })
      const { rows: table, languages } = TABLES[language]
      const [[, shortName, abbreviation], ...entries] = table

      expect(main().queryByRole("table")).toBeNull()
      const list = main().getByRole("list", {
        name: /Organisations|Sefydliadau/,
      })
      expect(
        within(list)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual(
        entries.map(
          ([full, short, abbreviated]) =>
            `${full}${shortName}${short}${
              abbreviated.startsWith("—") ? "" : `${abbreviation}${abbreviated}`
            }`,
        ),
      )
      expect(marked(list)).toEqual(languages)
    },
  )

  it.each([
    ["a Product Lead", PRODUCT_LEAD, "en"],
    ["a Viewer", VIEWER, "cy"],
  ] as const)(
    "gives %s the organisations alone, saying only admins can change them (S3)",
    async (_name, session, language) => {
      await renderOrganisations({ session, language })

      expect(main().getAllByRole("listitem")).toHaveLength(4)
      expect(main().queryByRole("button", { name: ADD })).toBeNull()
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
  it.each([
    ["organisations", ORGANISATIONS],
    ["none", []],
  ])(
    "offers nothing to add or change, though everyone may edit the families, with %s listed",
    async (_what, organisations) => {
      matchMediaQueries(TABLET_WIDTH)
      const user = userEvent.setup()
      await renderWithProviders({
        path: "/families",
        authState: connected,
        repository: createInMemoryRoadmapRepository([], {}, { organisations }),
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
      expect(section.queryAllByRole("rowheader")).toHaveLength(
        organisations.length,
      )
    },
  )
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
      "the abbreviation",
      { status: "abbreviation-taken", language: "en" },
      { en: "ECW", cy: "GLC" },
      ["Abbreviation (optional)"],
    ],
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
        addOrganisation: () => Promise.resolve(outcome),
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
      addOrganisation: () => Promise.resolve({ status: "limit-reached" }),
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

  it("holds the app for a lost answer", async () => {
    const { add } = await renderOrganisations({
      addOrganisation: () => Promise.resolve({ status: "unconfirmed" }),
    })
    await add()

    await expectWriteHold("The organisation may have been saved")
  })

  it("asks to sign in again when the session ends under it, then sends what was typed", async () => {
    const answers = [
      () => Promise.reject(new AppError("unauthenticated")),
      () => Promise.resolve({ status: "name-taken" as const }),
    ]
    const { authClient, added, add, press } = await renderOrganisations({
      addOrganisation: () =>
        answers.shift()?.() ?? Promise.reject(new AppError("unknown")),
    })
    await add()
    await screen.findByRole("alert")
    expect(authClient.getSnapshot().status).toBe("expired")

    await press("Add organisation")
    await findReconnectDialog()
    expect(added).toHaveBeenCalledOnce()
    // Signed in again, in the tab the dialog's link opens.
    act(() => {
      authClient.setState(apiConnected(ADMIN))
    })

    await waitFor(() => {
      expect(added).toHaveBeenCalledTimes(2)
    })
    expect(added.mock.calls[1]).toEqual(added.mock.calls[0])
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
    const { openPanel, fill } = await renderOrganisations()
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

describe("The open form as the member or tenant changes (STY-246 S3)", () => {
  it("stays once the role may no longer edit the lists, says so when refused, and leaves focus on the heading", async () => {
    const { authClient, user, add } = await renderOrganisations({
      addOrganisation: () => Promise.reject(new AppError("forbidden")),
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
      addOrganisation: held,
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
