import type { QueryClient } from "@tanstack/svelte-query"
import { screen, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { flushSync } from "svelte"
import { describe, expect, it, vi } from "vitest"

import type { ApiSession, Permission } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createInMemoryRoadmapRepository } from "@/features/roadmaps/testing/in-memory-roadmap-repository"
import type { Language } from "@/i18n"
import { AppError } from "@/lib/errors"
import { DESKTOP_WIDTH } from "@/lib/media-queries"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import AccountPage from "./account-page.svelte"

// STY-197: a Product Lead sees the roadmaps assigned to them on Account, beside their
// role, with where to change who leads them (STY-170 D6, D9, D13–D16, D21, D22, D24).

function sessionOf(permissions: readonly Permission[]): ApiSession {
  const session = createTestApiSession()
  return {
    ...session,
    memberships: session.memberships.map((membership) => ({
      ...membership,
      permissions,
    })),
  }
}

async function readAgain(queryClient: QueryClient): Promise<void> {
  await queryClient.refetchQueries()
  flushSync()
}

/** Four roadmaps, out of title order; the reader may edit three of them. */
const roadmaps: Roadmap[] = [
  createTestRoadmap("welsh-clinical-portal", "Welsh Clinical Portal"),
  createTestRoadmap("pathology-results", "Pathology results", {
    canEdit: false,
    canPublish: false,
  }),
  createTestRoadmap("nhs-wales-app", "NHS Wales App", { published: false }),
  createTestRoadmap("cancer-informatics", "Cancer informatics"),
]
const readOnly = roadmaps.map((roadmap) => ({
  ...roadmap,
  canEdit: false,
  canPublish: false,
}))

const HINT =
  "To add a co-lead or unassign yourself, open a roadmap and choose Assigned leads from its More menu, or ask an admin."

const productLead = sessionOf([
  "roadmaps:create",
  "roadmaps:edit",
  "roadmaps:publish",
  "tags:edit",
])

function renderAccount({
  session = productLead,
  listed = roadmaps,
  language,
}: {
  session?: ApiSession
  listed?: readonly Roadmap[]
  language?: Language
} = {}) {
  const repository = createInMemoryRoadmapRepository(listed)
  const rendered = renderWithProviders(AccountPage, {
    authMode: "api",
    authState: apiConnected(session),
    url: "/account",
    routeId: "/account",
    repository,
    ...(language ? { language } : {}),
  })
  return { user: userEvent.setup(), repository, ...rendered }
}

function profile() {
  return within(
    screen.getByRole("region", {
      name: /^(Profile and organisation|Proffil a sefydliad)$/,
    }),
  )
}

/** The section's heading, a level below the person's name. */
function assignedHeading(name: RegExp | string = /^Assigned roadmaps/) {
  return profile().findByRole("heading", { level: 3, name })
}

/** The section the heading leads, up to the hint. */
function assignedSection() {
  const heading = profile().getByRole("heading", {
    level: 3,
    name: /^(Assigned roadmaps|Mapiau trywydd a neilltuwyd)/,
  })
  if (!heading.parentElement) throw new Error("No section")
  return within(heading.parentElement)
}

function linkNames() {
  return assignedSection()
    .queryAllByRole("link")
    .map((link) => link.textContent)
}

describe("a Product Lead's assigned roadmaps on Account (S6)", () => {
  it("lists the roadmaps they may edit, by title, as links to their tenant's pages, under a count, with how to change who leads them", async () => {
    renderAccount()

    expect(await assignedHeading("Assigned roadmaps (3)")).toBeInTheDocument()
    expect(linkNames()).toEqual([
      "Cancer informatics",
      "NHS Wales App",
      "Welsh Clinical Portal",
    ])
    expect(
      assignedSection().getByRole("link", { name: "NHS Wales App" }),
    ).toHaveAttribute("href", "#/dhcw/roadmaps/nhs-wales-app")
    // Plain links: no tag for a roadmap not published.
    expect(assignedSection().queryByText("Not published")).toBeNull()
    expect(assignedSection().getByText(HINT)).toBeInTheDocument()
  })

  it("shows the first three until Show all, named as the reader's own", async () => {
    const { user } = renderAccount({
      listed: [
        ...roadmaps,
        createTestRoadmap("shared-care-record", "Shared care record"),
        createTestRoadmap("appointment-booking", "Appointment booking"),
      ],
    })
    await assignedHeading("Assigned roadmaps (5)")
    expect(linkNames()).toHaveLength(3)

    await user.click(
      assignedSection().getByRole("button", {
        name: "Show all 5 roadmaps assigned to you",
      }),
    )

    expect(linkNames()).toHaveLength(5)
    expect(
      assignedSection().getByRole("button", {
        name: "Show fewer roadmaps assigned to you",
      }),
    ).toBeInTheDocument()
  })

  it("drops a roadmap at once when a read finds its edit access gone (D16)", async () => {
    const { repository, queryClient } = renderAccount()
    await assignedHeading("Assigned roadmaps (3)")

    repository.coLead((listed) => {
      const index = listed.findIndex(({ id }) => id === "nhs-wales-app")
      const [lost] = listed.splice(index, 1)
      if (lost) listed.push({ ...lost, canEdit: false, canPublish: false })
    })
    await readAgain(queryClient)

    expect(await assignedHeading("Assigned roadmaps (2)")).toBeInTheDocument()
    expect(linkNames()).toEqual(["Cancer informatics", "Welsh Clinical Portal"])
  })

  it("says none are assigned yet and whom to ask, suggesting adding one to a member who may (D13, D24)", async () => {
    renderAccount({ listed: readOnly })

    expect(await assignedHeading("Assigned roadmaps (0)")).toBeInTheDocument()
    const section = assignedSection()
    expect(
      section.getByText("No roadmaps assigned to you yet"),
    ).toBeInTheDocument()
    expect(
      section.getByText(
        "Ask an admin or an assigned lead to add you to a roadmap, or add one from the roadmap list.",
      ),
    ).toBeInTheDocument()
    expect(section.queryByText(/More|Assigned leads|Manage leads/)).toBeNull()
  })

  it("leaves adding a roadmap out of the hint to a member who may not add one", async () => {
    renderAccount({
      session: sessionOf(["roadmaps:edit"]),
      listed: readOnly,
    })

    await assignedHeading("Assigned roadmaps (0)")
    expect(
      assignedSection().getByText(
        "Ask an admin or an assigned lead to add you to a roadmap.",
      ),
    ).toBeInTheDocument()
  })

  it.each([
    [
      "an Admin, who edits every roadmap",
      ["roadmaps:edit", "roadmaps:edit-any"],
    ],
    ["a Viewer, who edits none", []],
  ] as const)(
    "shows no assigned roadmaps to %s (D6, D15)",
    async (_, permissions) => {
      // The workspace's navigation lists the roadmaps from 1024px.
      matchMediaQueries(DESKTOP_WIDTH)
      renderAccount({
        session: sessionOf([...permissions]),
      })
      // The workspace's navigation has listed the roadmaps the page would read.
      expect(
        await screen.findByRole("link", { name: "NHS Wales App" }),
      ).toBeInTheDocument()

      expect(
        profile().queryByRole("heading", { name: /Assigned roadmaps/ }),
      ).toBeNull()
      expect(profile().queryByRole("link")).toBeNull()
    },
  )

  it("is Welsh, a roadmap untitled in Welsh marked as English", async () => {
    renderAccount({
      language: "cy",
      // Titled in English alone.
      listed: [createTestRoadmap("nhs-wales-app", "NHS Wales App")],
    })

    expect(
      await assignedHeading("Mapiau trywydd a neilltuwyd (1)"),
    ).toBeInTheDocument()
    const link = assignedSection().getByRole("link", { name: "NHS Wales App" })
    expect(link.querySelector("[lang='en']")).not.toBeNull()
    expect(
      assignedSection().getByText(
        "I ychwanegu cyd-arweinydd neu ddad-neilltuo eich hun, agorwch fap trywydd a dewiswch Arweinwyr penodedig o'i ddewislen Mwy, neu gofynnwch i weinyddwr.",
      ),
    ).toBeInTheDocument()
  })
})

describe("the assigned roadmaps' read on Account (S7)", () => {
  it("loads in place, said to assistive technology, with no count or hint yet", async () => {
    const repository = createInMemoryRoadmapRepository(roadmaps)
    vi.spyOn(repository, "listRoadmaps").mockReturnValue(
      new Promise<never>(() => undefined),
    )
    renderWithProviders(AccountPage, {
      authMode: "api",
      authState: apiConnected(productLead),
      url: "/account",
      routeId: "/account",
      repository,
    })

    expect(await assignedHeading("Assigned roadmaps")).toBeInTheDocument()
    expect(assignedSection().getByRole("status")).toHaveTextContent(
      "Loading roadmaps…",
    )
    expect(assignedSection().queryByText(HINT)).toBeNull()
  })

  it("says the first read failed in a panel titled below the section's heading, and lists them once Retry reads them (D21, D22)", async () => {
    const repository = createInMemoryRoadmapRepository(roadmaps)
    const listRoadmaps = vi
      .spyOn(repository, "listRoadmaps")
      .mockRejectedValue(new AppError("network"))
    const user = userEvent.setup()
    renderWithProviders(AccountPage, {
      authMode: "api",
      authState: apiConnected(productLead),
      url: "/account",
      routeId: "/account",
      repository,
    })

    const alert = await profile().findByRole("alert")
    expect(alert).toHaveTextContent("Couldn't load the assigned roadmaps")
    // A title, not a heading larger than the section's own.
    expect(within(alert).queryByRole("heading")).toBeNull()

    listRoadmaps.mockRestore()
    await user.click(within(alert).getByRole("button", { name: "Retry" }))

    expect(await assignedHeading("Assigned roadmaps (3)")).toBeInTheDocument()
    expect(profile().queryByRole("alert")).toBeNull()
  })

  it("keeps the roadmaps read before under an alert when a refresh fails", async () => {
    const { repository, queryClient } = renderAccount()
    await assignedHeading("Assigned roadmaps (3)")

    vi.spyOn(repository, "listRoadmaps").mockRejectedValue(
      new AppError("network"),
    )
    await readAgain(queryClient)

    const alert = await profile().findByRole("alert")
    expect(alert).toHaveTextContent("Couldn't refresh the roadmaps")
    expect(linkNames()).toHaveLength(3)
  })

  it("checks the session again when the read is refused (STY-113 D15)", async () => {
    const repository = createInMemoryRoadmapRepository(roadmaps)
    vi.spyOn(repository, "listRoadmaps").mockRejectedValue(
      new AppError("forbidden"),
    )
    const { authClient } = renderWithProviders(AccountPage, {
      authMode: "api",
      authState: apiConnected(productLead),
      url: "/account",
      routeId: "/account",
      repository,
    })
    if (authClient.mode !== "api") throw new Error("Expected an API client")

    await profile().findByRole("alert")
    expect(authClient.refreshSession).toHaveBeenCalled()
  })
})
