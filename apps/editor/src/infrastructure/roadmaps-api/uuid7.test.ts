import { describe, expect, it } from "vitest"

import { createUuid7 } from "./uuid7"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Its 128 bits, most significant first. */
function bitsOf(uuid: string): string {
  return Array.from(uuid.replaceAll("-", ""), (digit) =>
    parseInt(digit, 16).toString(2).padStart(4, "0"),
  ).join("")
}

describe("createUuid7 (RFC 9562 §5.7, STY-129 S1)", () => {
  it("carries the time in its first 48 bits, version 7 and variant 10", () => {
    const now = Date.UTC(2026, 11, 4, 8, 0, 0, 123)

    const uuid = createUuid7(now)

    expect(uuid).toMatch(UUID)
    const bits = bitsOf(uuid)
    expect(parseInt(bits.slice(0, 48), 2)).toBe(now)
    expect(bits.slice(48, 52)).toBe("0111")
    expect(bits.slice(64, 66)).toBe("10")
  })

  it("fills the rest with the random bytes given, keeping version and variant", () => {
    const ones = createUuid7(0, (bytes) => bytes.fill(0xff))
    const zeros = createUuid7(0, (bytes) => bytes.fill(0))

    expect(ones).toBe("00000000-0000-7fff-bfff-ffffffffffff")
    expect(zeros).toBe("00000000-0000-7000-8000-000000000000")
  })

  it("draws its random bits from the platform by default, so one in the same millisecond is new", () => {
    const now = Date.now()

    expect(createUuid7(now)).not.toBe(createUuid7(now))
  })
})
