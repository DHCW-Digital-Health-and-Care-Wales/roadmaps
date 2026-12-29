import { screen, within } from "@testing-library/react"
import { vi } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import type { ReadSnapshotOutcome } from "@/domain/roadmap/roadmap-snapshots-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"
import type { Language } from "@/i18n"
import { renderWithProviders } from "@/test/render-with-providers"

import { createInMemorySnapshotsRepository } from "./in-memory-snapshots-repository"

export const PUBLISHED_ID = "019b0000-0000-7000-8000-000000001001"
export const DRAFT_ID = "019b0000-0000-7000-8000-000000001002"
export const UNKNOWN_ID = "019b0000-0000-7000-8000-000000009999"
export const DRAFT_PATH = "/dhcw/roadmaps/nhs-wales-app"
export const COMPARISON_PATH = `${DRAFT_PATH}/compare/${DRAFT_ID}/${PUBLISHED_ID}`

export const item = (
  id: string,
  placement: "now" | "next",
  description: { en: string; cy: string } | null = null,
) => createTestRoadmapItem(id, { id, placement, description })

export const PUBLISHED = makeSnapshotDetail(PUBLISHED_ID, {
  revision: 4,
  createdAt: new Date(2027, 0, 21, 10, 40).toISOString(),
  author: { kind: "person", displayName: "Rhys Pritchard" },
  note: "January review with the health boards",
  isPublished: true,
  items: [
    item("Referrals", "now", { en: "Send a referral", cy: "" }),
    item("Letters", "now"),
    item("Bookings", "now", { en: "Book online", cy: "Archebu ar-lein" }),
    item("Records", "next"),
    item("Reminders", "next"),
  ],
})

export const DRAFT = makeSnapshotDetail(DRAFT_ID, {
  revision: 6,
  createdAt: new Date(2027, 2, 18, 16, 20).toISOString(),
  author: { kind: "person", displayName: "Carys Evans" },
  note: null,
  isLatestDraft: true,
  items: [
    item("Bookings", "now", { en: "Book by phone", cy: "Archebu ar-lein" }),
    item("Referrals", "now", { en: "Send your referral", cy: "" }),
    item("Records", "now"),
    item("Reminders", "next"),
    item("Tests", "next"),
  ],
})

export const ROADMAP = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
  published: true,
  canEdit: true,
  canPublish: true,
  draftStatus: {
    latestSnapshotId: DRAFT_ID,
    publication: {
      snapshotId: PUBLISHED_ID,
      publishedAt: "2027-01-21T11:00:00Z",
    },
    hasUnpublishedChanges: true,
  },
})

export const UP_TO_DATE = {
  ...ROADMAP,
  draftStatus: {
    latestSnapshotId: PUBLISHED_ID,
    publication: {
      snapshotId: PUBLISHED_ID,
      publishedAt: "2027-01-21T11:00:00Z",
    },
    hasUnpublishedChanges: false,
  },
}

export type Read = () => Promise<ReadSnapshotOutcome>

export const loaded =
  (snapshot: RoadmapSnapshotDetail): Read =>
  () =>
    Promise.resolve({ status: "loaded", snapshot })

export function main() {
  return within(screen.getByRole("main"))
}

/** Renders `path` with the two versions as read, or as `reads` answers for either. */
export async function renderPage({
  path = COMPARISON_PATH,
  published = loaded(PUBLISHED),
  draft = loaded(DRAFT),
  roadmap = ROADMAP,
  language = "en",
  authState = apiConnected(createTestApiSession()),
}: {
  path?: string
  published?: Read
  draft?: Read
  roadmap?: Roadmap
  language?: Language
  authState?: AuthState
} = {}) {
  const getSnapshot = vi.fn((_roadmap: Roadmap, id: string) => {
    if (id === PUBLISHED_ID) return published()
    if (id === DRAFT_ID) return draft()
    return Promise.resolve<ReadSnapshotOutcome>({ status: "not-found" })
  })
  const rendered = await renderWithProviders({
    path,
    authMode: "api",
    authState,
    roadmaps: [roadmap],
    roadmapItems: { [ROADMAP.id]: DRAFT.items },
    language,
    snapshotsRepositoryFor: () => ({
      ...createInMemorySnapshotsRepository({ snapshots: [] }),
      getSnapshot,
    }),
  })
  return { ...rendered, getSnapshot }
}

export const findBanner = () =>
  main().findByRole("region", { name: "Compare versions" })

/** The card of the item headed `title`. */
export function card(title: RegExp) {
  const found = main()
    .getAllByRole("article")
    .find((article) =>
      title.test(within(article).getByRole("heading").textContent),
    )
  if (!found) throw new Error(`No card for ${String(title)}`)
  return within(found)
}

/** The horizon or section headed `name`. */
export const section = (name: string) =>
  within(main().getByRole("region", { name }))

/** Now's items in the order of the version saved on `day`. */
export const orderOn = (day: string) =>
  within(section("Now, 3 items").getByRole("list", { name: day }))
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent)
