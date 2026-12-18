import { describe, expect, it, vi } from "vitest"

import { AppError } from "@/lib/errors"

import { sendReplayingOnce } from "./send-replaying-once"

const LOST = new AppError("network")
const ON_SERVER = new AppError("unknown", { status: 503 })
const REFUSED = new AppError("forbidden", { status: 403 })

/** A send answering each call in turn: a value resolves, an `AppError` rejects. */
function sendAnswering(...answers: (string | AppError)[]) {
  return vi.fn<(idempotencyKey: string) => Promise<string>>(() => {
    const answer = answers.shift()
    if (answer === undefined) throw new Error("Sent once too often")
    return answer instanceof AppError
      ? Promise.reject(answer)
      : Promise.resolve(answer)
  })
}

describe("sendReplayingOnce (STY-149 S2, D5; STY-227 S2)", () => {
  it.each([
    [
      "answered on the first send",
      ["saved"],
      { status: "answered", answer: "saved", replayed: false },
    ],
    [
      "lost, then answered on replay",
      [LOST, "saved"],
      { status: "answered", answer: "saved", replayed: true },
    ],
    ["lost twice", [LOST, LOST], { status: "unconfirmed" }],
    [
      "lost, then failed on the server",
      [LOST, ON_SERVER],
      { status: "unconfirmed" },
    ],
  ] as const)(
    "comes to its answer with replay provenance, or unconfirmed, once %s",
    async (_name, answers, came) => {
      const send = sendAnswering(...answers)

      await expect(sendReplayingOnce(send)).resolves.toEqual(came)
      expect(send).toHaveBeenCalledTimes(answers.length)
    },
  )

  it.each([
    ["refused on the first send", [REFUSED], REFUSED, false],
    ["failed on the server on the first send", [ON_SERVER], ON_SERVER, false],
    ["lost, then refused on replay", [LOST, REFUSED], REFUSED, true],
  ] as const)(
    "returns a refused outcome with replay provenance, sending no more, once %s",
    async (_name, answers, error, replayed) => {
      const send = sendAnswering(...answers)

      const result = await sendReplayingOnce(send)
      expect(result).toEqual({ status: "refused", error, replayed })
      if (result.status === "refused") {
        expect(result.error).toBe(error)
      }
      expect(send).toHaveBeenCalledTimes(answers.length)
    },
  )

  it("sends its replay under the key it was first sent under, new to the write", async () => {
    const send = sendAnswering(LOST, "saved")
    const other = sendAnswering("saved")

    await sendReplayingOnce(send)
    await sendReplayingOnce(other)

    const [[first], [replay]] = send.mock.calls as [[string], [string]]
    expect(replay).toBe(first)
    expect(other.mock.calls[0]?.[0]).not.toBe(first)
  })
})
