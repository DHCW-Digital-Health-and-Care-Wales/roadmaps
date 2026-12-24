import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it } from "vitest"

import type { PublishedStateChange } from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"
import { server } from "@/test/msw-server"

import {
  answerAddRoadmap,
  answerRoadmaps,
  createdRoadmap,
  newRoadmap,
  PERSON_ID,
  repositoryFor,
  UUID,
} from "./testing/api-roadmap-harness"
import { errorEnvelope } from "./testing/error-envelope"
import { createTestRoadmapResponse } from "./testing/roadmap-response"

const response = createTestRoadmapResponse()
const ROADMAP_ID = response.id

const LATEST_SNAPSHOT_ID = response.latestSnapshot.id
const OLDER_SNAPSHOT_ID = "5b0f1c2a-1d2e-4f30-8a41-000000000005"
const OTHER_SNAPSHOT_ID = "5b0f1c2a-1d2e-4f30-8a41-000000000006"

/** The roadmap as its page loaded it: known by its slug, with its UUID and draftStatus. */
const LOADED: Roadmap = {
  ...createTestRoadmap("nhs-wales-app", "NHS Wales App"),
  itemsLocation: ROADMAP_ID,
  published: false,
  draftStatus: {
    latestSnapshotId: LATEST_SNAPSHOT_ID,
    publication: null,
    hasUnpublishedChanges: false,
  },
}

interface SentState {
  readonly path: string
  readonly headers: Headers
  readonly body: string
}

/**
 * Answers the roadmap's `POST /publish` and `/unpublish` with `answer`, recording each
 * request's path, headers and raw body.
 */
function answerStateWrite(
  answer: (sent: SentState) => Response | Promise<Response>,
): SentState[] {
  const sent: SentState[] = []
  server.use(
    http.post(
      "/api/v1/tenants/dhcw/roadmaps/:roadmapId/:action",
      async ({ request }) => {
        const each = {
          path: new URL(request.url).pathname,
          headers: request.headers,
          body: await request.text(),
        }
        sent.push(each)
        return answer(each)
      },
    ),
  )
  return sent
}

/** The roadmap as the API answers a state write with: in the state asked. */
function stateAnswer({ path }: SentState): Response {
  return HttpResponse.json(
    createTestRoadmapResponse(
      path.endsWith("/publish") ? {} : { publication: null },
    ),
  )
}

const STATE_WRITES: readonly (readonly [
  string,
  PublishedStateChange,
  "publish" | "unpublish",
])[] = [
  ["publishes", { published: true }, "publish"],
  ["unpublishes", { published: false }, "unpublish"],
]

describe("ApiRoadmapRepository retired parity shim (STY-186 D18)", () => {
  const loaded = {
    ...createTestRoadmap("nhs-wales-app", "NHS Wales App"),
    itemsLocation: response.id,
    published: false,
  }

  it.each<[string, (repository: RoadmapRepository) => Promise<unknown>]>([
    [
      "publishRoadmapChanges",
      (repository) =>
        repository.publishRoadmapChanges("nhs-wales-app", NO_CHANGES),
    ],
    [
      "setRoadmapPublished with changes",
      (repository) =>
        repository.setRoadmapPublished(loaded, {
          published: true,
          changes: NO_CHANGES,
        }),
    ],
  ])("fails closed on %s with zero HTTP requests", async (_label, invoke) => {
    const requests: string[] = []
    server.use(
      http.all("/api/v1/*", ({ request }) => {
        requests.push(`${request.method} ${new URL(request.url).pathname}`)
        return HttpResponse.json({})
      }),
    )

    const error: unknown = await invoke(repositoryFor()).catch(
      (reason: unknown) => reason,
    )
    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ kind: "unknown", retryable: false })
    expect(requests).toEqual([])
  })
})

describe("ApiRoadmapRepository.setRoadmapPublished, its state alone (STY-142 S1, STY-185 D9, STY-227 S1)", () => {
  it("publishes by a JSON POST naming loaded.draftStatus without any prior listRoadmaps or private snapshot cache", async () => {
    const repository = repositoryFor()
    const sent = answerStateWrite(stateAnswer)

    await expect(
      repository.setRoadmapPublished(LOADED, { published: true }),
    ).resolves.toEqual({ status: "set" })
    await repository.setRoadmapPublished(LOADED, { published: true })

    const [first = expect.fail("nothing sent"), second] = sent
    expect(first.path).toBe(
      `/api/v1/tenants/dhcw/roadmaps/${ROADMAP_ID}/publish`,
    )
    expect(JSON.parse(first.body)).toEqual({
      snapshotId: LATEST_SNAPSHOT_ID,
      expectedPublishedSnapshotId: null,
    })
    expect(first.headers.get("Content-Type")).toBe("application/json")
    expect(first.headers.get("Idempotency-Key")).toMatch(UUID)
    expect(first.headers.get("X-Roadmaps-Person-Id")).toBe(PERSON_ID)
    expect(second?.headers.get("Idempotency-Key")).not.toBe(
      first.headers.get("Idempotency-Key"),
    )
    // No hidden #snapshots cache: a second call with the same loaded Roadmap sends its own draftStatus.
    expect(JSON.parse(second?.body ?? "{}")).toEqual({
      snapshotId: LATEST_SNAPSHOT_ID,
      expectedPublishedSnapshotId: null,
    })
  })

  it("sends loaded.draftStatus.publication.snapshotId as expectedPublishedSnapshotId when republishing a newer draft", async () => {
    const repository = repositoryFor()
    const sent = answerStateWrite(stateAnswer)
    const draftAhead: Roadmap = {
      ...LOADED,
      published: true,
      draftStatus: {
        latestSnapshotId: LATEST_SNAPSHOT_ID,
        publication: {
          snapshotId: OLDER_SNAPSHOT_ID,
          publishedAt: "2024-12-01T09:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    }

    await expect(
      repository.setRoadmapPublished(draftAhead, { published: true }),
    ).resolves.toEqual({ status: "set" })

    expect(JSON.parse(sent[0]?.body ?? "{}")).toEqual({
      snapshotId: LATEST_SNAPSHOT_ID,
      expectedPublishedSnapshotId: OLDER_SNAPSHOT_ID,
    })
  })

  it("unpublishes by a JSON POST with {}, under a new key, without needing draftStatus", async () => {
    const sent = answerStateWrite(stateAnswer)
    const repository = repositoryFor()
    const withoutStatus: Roadmap = {
      ...createTestRoadmap("nhs-wales-app", "NHS Wales App"),
      itemsLocation: ROADMAP_ID,
    }

    await expect(
      repository.setRoadmapPublished(withoutStatus, { published: false }),
    ).resolves.toEqual({ status: "set" })
    await repository.setRoadmapPublished(withoutStatus, { published: false })

    const [first = expect.fail("nothing sent"), second] = sent
    expect(first.path).toBe(
      `/api/v1/tenants/dhcw/roadmaps/${ROADMAP_ID}/unpublish`,
    )
    expect(JSON.parse(first.body)).toEqual({})
    expect(first.headers.get("Content-Type")).toBe("application/json")
    expect(first.headers.get("Idempotency-Key")).toMatch(UUID)
    expect(first.headers.get("X-Roadmaps-Person-Id")).toBe(PERSON_ID)
    expect(second?.headers.get("Idempotency-Key")).not.toBe(
      first.headers.get("Idempotency-Key"),
    )
  })

  it("maps draftStatus from addRoadmap so publishing a new roadmap needs no list read", async () => {
    const createdSnapshotId = "5b0f1c2a-1d2e-4f30-8a41-000000000090"
    answerAddRoadmap((each) =>
      HttpResponse.json(
        createdRoadmap(each, {
          latestSnapshot: { id: createdSnapshotId, revision: 1 },
          publication: null,
        }),
        { status: 201 },
      ),
    )
    const reads = answerRoadmaps(() => HttpResponse.json({ roadmaps: [] }))
    const sent = answerStateWrite((each) =>
      HttpResponse.json(
        createTestRoadmapResponse({
          id: each.path.split("/").at(-2) ?? ROADMAP_ID,
          latestSnapshot: { id: createdSnapshotId, revision: 1 },
          publication: {
            snapshotId: createdSnapshotId,
            revision: 1,
            publishedAt: "2026-12-18T09:00:00Z",
          },
        }),
      ),
    )
    const repository = repositoryFor()
    const added = await repository.addRoadmap(newRoadmap())
    if (added.status !== "added") expect.fail("expected added")
    expect(added.roadmap.draftStatus).toEqual({
      latestSnapshotId: createdSnapshotId,
      publication: null,
      hasUnpublishedChanges: false,
    })

    await expect(
      repository.setRoadmapPublished(added.roadmap, { published: true }),
    ).resolves.toEqual({ status: "set" })

    expect(reads).toEqual([])
    expect(JSON.parse(sent[0]?.body ?? "{}")).toEqual({
      snapshotId: createdSnapshotId,
      expectedPublishedSnapshotId: null,
    })
  })

  it("fails closed without reading roadmaps or consulting a private snapshot cache when loaded.draftStatus is absent (STY-227 S1)", async () => {
    answerRoadmaps(() => HttpResponse.json({ roadmaps: [response] }))
    const repository = repositoryFor()
    // Even after listRoadmaps(), there is no private #snapshots fallback for a Roadmap lacking draftStatus.
    await repository.listRoadmaps()
    const reads = answerRoadmaps(() =>
      HttpResponse.json({ roadmaps: [response] }),
    )
    const sent = answerStateWrite(stateAnswer)
    const withoutDraftStatus: Roadmap = {
      ...createTestRoadmap("nhs-wales-app", "NHS Wales App"),
      itemsLocation: ROADMAP_ID,
      published: false,
    }

    const error: unknown = await repository
      .setRoadmapPublished(withoutDraftStatus, { published: true })
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ kind: "unknown", retryable: false })
    expect(reads).toEqual([])
    expect(sent).toEqual([])
  })

  it("maps 409 roadmap.publication_conflict to changed with fresh draftStatus via one listRoadmaps read (STY-185 D9, STY-227 S1)", async () => {
    const repository = repositoryFor()
    const refreshedResponse = createTestRoadmapResponse({
      latestSnapshot: { id: OTHER_SNAPSHOT_ID, revision: 5 },
      publication: {
        snapshotId: OLDER_SNAPSHOT_ID,
        revision: 4,
        publishedAt: "2026-12-18T10:00:00Z",
      },
      hasUnpublishedChanges: true,
    })
    const reads = answerRoadmaps(() =>
      HttpResponse.json({ roadmaps: [refreshedResponse] }),
    )
    let calls = 0
    const sent = answerStateWrite(() => {
      calls += 1
      return calls === 1
        ? errorEnvelope(409, "roadmap.publication_conflict")
        : HttpResponse.json(
            createTestRoadmapResponse({
              latestSnapshot: { id: OTHER_SNAPSHOT_ID, revision: 5 },
              publication: {
                snapshotId: OTHER_SNAPSHOT_ID,
                revision: 5,
                publishedAt: "2026-12-18T10:01:00Z",
              },
            }),
          )
    })

    const outcome = await repository.setRoadmapPublished(LOADED, {
      published: true,
    })

    expect(outcome).toEqual({
      status: "changed",
      roadmap: expect.objectContaining({
        id: "nhs-wales-app",
        itemsLocation: ROADMAP_ID,
        published: true,
        draftStatus: {
          latestSnapshotId: OTHER_SNAPSHOT_ID,
          publication: {
            snapshotId: OLDER_SNAPSHOT_ID,
            publishedAt: "2026-12-18T10:00:00Z",
          },
          hasUnpublishedChanges: true,
        },
      }) as unknown,
    })
    expect(reads).toHaveLength(1)
    if (outcome.status !== "changed") expect.fail("expected changed")
    // A subsequent publish passes the refreshed Roadmap (carrying fresh draftStatus).
    await expect(
      repository.setRoadmapPublished(outcome.roadmap, { published: true }),
    ).resolves.toEqual({ status: "set" })
    expect(JSON.parse(sent[1]?.body ?? "{}")).toEqual({
      snapshotId: OTHER_SNAPSHOT_ID,
      expectedPublishedSnapshotId: OLDER_SNAPSHOT_ID,
    })
  })

  it("maps 409 roadmap.publication_conflict to roadmap-not-found when the refresh no longer lists it", async () => {
    const repository = repositoryFor()
    const reads = answerRoadmaps(() => HttpResponse.json({ roadmaps: [] }))
    answerStateWrite(() => errorEnvelope(409, "roadmap.publication_conflict"))

    await expect(
      repository.setRoadmapPublished(LOADED, { published: true }),
    ).resolves.toEqual({ status: "roadmap-not-found" })
    expect(reads).toHaveLength(1)
  })

  it("rejects as the refresh read does when listRoadmaps fails after 409 roadmap.publication_conflict", async () => {
    const repository = repositoryFor()
    answerRoadmaps(() => errorEnvelope(500, "server.internal_error"))
    answerStateWrite(() => errorEnvelope(409, "roadmap.publication_conflict"))

    const error: unknown = await repository
      .setRoadmapPublished(LOADED, { published: true })
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ kind: "unknown", status: 500 })
  })

  it.each(STATE_WRITES)(
    "%s: rejects with the abort reason once cancelled before it is sent, sending nothing",
    async (_name, change) => {
      const sent = answerStateWrite(stateAnswer)
      const reason = new DOMException("Cancelled", "AbortError")

      await expect(
        repositoryFor().setRoadmapPublished(LOADED, change, {
          signal: AbortSignal.abort(reason),
        }),
      ).rejects.toBe(reason)
      expect(sent).toEqual([])
    },
  )

  it("waits for the write's answer once it is sent, however it is cancelled", async () => {
    const repository = repositoryFor()
    const controller = new AbortController()
    answerStateWrite((each) => {
      // Cancelled while the write is on its way.
      controller.abort()
      return stateAnswer(each)
    })

    const outcome = await repository.setRoadmapPublished(
      LOADED,
      { published: true },
      { signal: controller.signal },
    )

    expect(outcome).toEqual({ status: "set" })
  })

  it.each(STATE_WRITES)(
    "%s: is roadmap-not-found when the API finds no roadmap it may write, unknown or retired",
    async (_name, change) => {
      const repository = repositoryFor()
      const sent = answerStateWrite(() =>
        errorEnvelope(404, "request.not_found"),
      )

      await expect(
        repository.setRoadmapPublished(LOADED, change),
      ).resolves.toEqual({ status: "roadmap-not-found" })
      expect(sent).toHaveLength(1)
    },
  )

  it.each([
    [
      "a refusal of the caller's right",
      () => errorEnvelope(403, "authz.forbidden"),
      { kind: "forbidden", status: 403, retryable: false },
    ],
    [
      "an unreadable snapshot refusal",
      () => errorEnvelope(409, "roadmap.snapshot_unreadable"),
      { kind: "unknown", status: 409, retryable: false },
    ],
  ])("rejects %s, sending it once", async (_name, answer, expected) => {
    const repository = repositoryFor()
    const sent = answerStateWrite(answer)

    const error: unknown = await repository
      .setRoadmapPublished(LOADED, { published: true })
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject(expected)
    expect(sent).toHaveLength(1)
  })
})

describe("ApiRoadmapRepository.setRoadmapPublished, its state alone, once its answer is lost (STY-150 S2, D1, STY-185 D9)", () => {
  /** Loses the first write's answer, then answers the next with `replay`. */
  function loseFirstAnswer(replay: (sent: SentState) => Response) {
    let calls = 0
    const sent = answerStateWrite((each) => {
      calls += 1
      return calls === 1 ? HttpResponse.error() : replay(each)
    })
    const reads = answerRoadmaps(() =>
      HttpResponse.json({ roadmaps: [response] }),
    )
    return { sent, reads }
  }

  it.each(STATE_WRITES)(
    "%s: sends it once more under the same key and exact body, set by the replay's answer, reading nothing",
    async (_name, change, action) => {
      const repository = repositoryFor()
      const { sent, reads } = loseFirstAnswer(stateAnswer)

      await expect(
        repository.setRoadmapPublished(LOADED, change),
      ).resolves.toEqual({ status: "set" })

      const [first = expect.fail("nothing sent"), replay] = sent
      expect(sent).toHaveLength(2)
      expect(replay?.path).toBe(
        `/api/v1/tenants/dhcw/roadmaps/${ROADMAP_ID}/${action}`,
      )
      expect(replay?.body).toBe(first.body)
      expect(JSON.parse(first.body)).toEqual(
        change.published
          ? {
              snapshotId: LATEST_SNAPSHOT_ID,
              expectedPublishedSnapshotId: null,
            }
          : {},
      )
      expect(replay?.headers.get("Idempotency-Key")).toBe(
        first.headers.get("Idempotency-Key"),
      )
      expect(reads).toEqual([])
    },
  )

  it.each(STATE_WRITES)(
    "%s: is unconfirmed when the replay answers the roadmap the other way, a co-lead having changed it since",
    async (_name, change) => {
      const repository = repositoryFor()
      const { sent, reads } = loseFirstAnswer(() =>
        HttpResponse.json(
          createTestRoadmapResponse(
            change.published ? { publication: null } : {},
          ),
        ),
      )

      await expect(
        repository.setRoadmapPublished(LOADED, change),
      ).resolves.toEqual({ status: "unconfirmed" })
      expect(sent).toHaveLength(2)
      expect(reads).toEqual([])
    },
  )

  it("publishes: is unconfirmed when the replay answers a different published snapshot (STY-185 D9)", async () => {
    const repository = repositoryFor()
    const { sent, reads } = loseFirstAnswer(() =>
      HttpResponse.json(
        createTestRoadmapResponse({
          latestSnapshot: { id: OTHER_SNAPSHOT_ID, revision: 5 },
          publication: {
            snapshotId: OTHER_SNAPSHOT_ID,
            revision: 5,
            publishedAt: "2026-12-18T10:00:00Z",
          },
        }),
      ),
    )

    await expect(
      repository.setRoadmapPublished(LOADED, { published: true }),
    ).resolves.toEqual({ status: "unconfirmed" })
    expect(sent).toHaveLength(2)
    expect(reads).toEqual([])
  })

  it.each(STATE_WRITES)(
    "%s: is unconfirmed when the replay finds no roadmap, retired since the write may have landed (CHO-143 S1)",
    async (_name, change) => {
      loseFirstAnswer(() => errorEnvelope(404, "request.not_found"))

      await expect(
        repositoryFor().setRoadmapPublished(LOADED, change),
      ).resolves.toEqual({ status: "unconfirmed" })
    },
  )

  it("is unconfirmed when the replay is lost too, sending it no more", async () => {
    const repository = repositoryFor()
    const { sent, reads } = loseFirstAnswer(() => HttpResponse.error())

    await expect(
      repository.setRoadmapPublished(LOADED, { published: true }),
    ).resolves.toEqual({ status: "unconfirmed" })
    expect(sent).toHaveLength(2)
    expect(reads).toEqual([])
  })
})
