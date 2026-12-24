import type { ErrorCode } from "@roadmaps/api-types"
import { describe, expect, it, vi } from "vitest"

import { AppError, type AppErrorKind } from "@/lib/errors"

import { ApiError } from "./api-error"
import { refusalByCode, settleWrite } from "./settle-write"

const LOST = new AppError("network")

/** The API's refusal, or one with no code it knows. */
function refusal(status: number, code?: ErrorCode, kind?: AppErrorKind) {
  return new ApiError(kind ?? "unknown", { status, code })
}

/** Settles a write answered in turn: a string resolves, an error rejects. */
function settle(...answers: (string | Error)[]) {
  const send = vi.fn(() => {
    const answer = answers.shift()
    return answer instanceof Error
      ? Promise.reject(answer)
      : Promise.resolve(answer)
  })
  return settleWrite(
    send,
    refusalByCode({
      "family.name_taken": "name-taken",
      "auth.provider_not_enabled": "provider-disabled",
      "scratch.version_conflict": "version-conflict",
      "request.not_found": "not-found",
    }),
  )
}

describe("settleWrite (CHO-143 S1)", () => {
  it("says whether its answer came from the replay", async () => {
    await expect(settle("saved")).resolves.toEqual({
      status: "answered",
      answer: "saved",
      replayed: false,
    })
    await expect(settle(LOST, "saved")).resolves.toEqual({
      status: "answered",
      answer: "saved",
      replayed: true,
    })
  })

  it.each([
    [409, "family.name_taken", "name-taken"],
    [400, "auth.provider_not_enabled", "provider-disabled"],
  ] as const)(
    "settles a %i %s the route names, whichever send it refuses",
    async (status, code, named) => {
      const refused = { status: "refused", refusal: named }

      await expect(settle(refusal(status, code))).resolves.toEqual(refused)
      await expect(settle(LOST, refusal(status, code))).resolves.toEqual(
        refused,
      )
    },
  )

  it.each([
    [409, "scratch.version_conflict", "version-conflict"],
    [404, "request.not_found", "not-found"],
  ] as const)(
    "settles a %i %s on the first send alone, as a replay meets it though the first send landed",
    async (status, code, named) => {
      const error = refusal(status, code)

      await expect(settle(error)).resolves.toEqual({
        status: "refused",
        refusal: named,
      })
      await expect(settle(LOST, error)).resolves.toEqual({
        status: "unconfirmed",
        error,
      })
    },
  )

  it.each([
    ["a 403", refusal(403, "authz.forbidden", "forbidden")],
    ["a 403 with no code", refusal(403, undefined, "forbidden")],
    ["a 404 with no code", refusal(404, undefined, "not-found")],
    ["a 422", refusal(422, "request.invalid")],
    ["a 429", refusal(429, undefined, "rate-limited")],
    ["a conflicting key", refusal(409, "request.idempotency_conflict")],
    ["an unknown code", refusal(409, undefined, "invalid-response")],
  ])(
    "rejects as it was for %s the route doesn't name, but leaves a replay so refused unconfirmed",
    async (_name, error) => {
      await expect(settle(error)).rejects.toBe(error)
      await expect(settle(LOST, error)).resolves.toEqual({
        status: "unconfirmed",
        error,
      })
    },
  )

  it("rejects for an ended session on either send, so it is ended at once", async () => {
    const error = refusal(401, "auth.person_mismatch", "unauthenticated")

    await expect(settle(error)).rejects.toBe(error)
    await expect(settle(LOST, error)).rejects.toBe(error)
  })

  it("rejects for a named refusal whose params are outside the contract, on either send", async () => {
    const outside = new AppError("invalid-response")
    const read = () => {
      throw outside
    }
    const error = refusal(409, "family.conflict")

    await expect(settleWrite(() => Promise.reject(error), read)).rejects.toBe(
      outside,
    )
    const send = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(LOST)
      .mockRejectedValueOnce(error)
    await expect(settleWrite(send, read)).rejects.toBe(outside)
  })
})
