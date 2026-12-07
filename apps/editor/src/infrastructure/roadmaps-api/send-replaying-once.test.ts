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

describe("sendReplayingOnce (STY-149 S2, D5)", () => {
  it.each([
    ["answered", ["saved"], { answered: true, answer: "saved" }],
    [
      "lost, then answered",
      [LOST, "saved"],
      { answered: true, answer: "saved" },
    ],
    ["lost twice", [LOST, LOST], { answered: false }],
    ["lost, then failed on the server", [LOST, ON_SERVER], { answered: false }],
  ] as const)(
    "comes to its answer, or none confirmed, once %s",
    async (_name, answers, came) => {
      const send = sendAnswering(...answers)

      await expect(sendReplayingOnce(send)).resolves.toEqual(came)
      expect(send).toHaveBeenCalledTimes(answers.length)
    },
  )

  it.each([
    ["refused", [REFUSED], REFUSED],
    ["failed on the server", [ON_SERVER], ON_SERVER],
    ["lost, then refused", [LOST, REFUSED], REFUSED],
  ] as const)(
    "rejects as it is, sending no more, once %s",
    async (_name, answers, error) => {
      const send = sendAnswering(...answers)

      await expect(sendReplayingOnce(send)).rejects.toBe(error)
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
