import { describe, expect, it } from "vitest"

import { average, change, pooled, share, spread, wilson } from "./stats.ts"

describe("wilson", () => {
  // Newcombe, "Two-sided confidence intervals for the single proportion", 1998, table I, method 3.
  it.each([
    [81, 263, 0.2553, 0.3662],
    [15, 148, 0.0624, 0.1605],
    [0, 20, 0, 0.1611],
    [1, 29, 0.0061, 0.1718],
  ])("gives the published limits for %i of %i", (passed, of, low, high) => {
    const found = wilson({ passed, of })
    expect(found.low).toBeCloseTo(low, 4)
    expect(found.high).toBeCloseTo(high, 4)
  })
})

describe("change", () => {
  // To three places, since the paper's z has more than our two.
  // Newcombe, "Interval estimation for the difference between independent proportions", 1998, table II, method 10.
  it.each([
    [48, 80, 56, 70, 0.0524, 0.3339],
    [3, 10, 9, 10, 0.1705, 0.809],
    [2, 7, 6, 7, 0.0582, 0.8062],
    [0, 29, 5, 56, -0.0381, 0.1926],
    [0, 20, 0, 10, -0.1611, 0.2775],
    [0, 20, 10, 10, 0.6791, 1],
  ])(
    "gives the published limits for %i of %i against %i of %i",
    (a, ofA, b, ofB, low, high) => {
      const found = change({ passed: a, of: ofA }, { passed: b, of: ofB })
      expect(found.mean).toBeCloseTo(b / ofB - a / ofA, 10)
      expect(found.low).toBeCloseTo(low, 3)
      expect(found.high).toBeCloseTo(high, 3)
    },
  )
})

describe("average", () => {
  it("claims no more for cases that all passed once than their trials show", () => {
    const once = { passed: 1, of: 1 }
    expect(average(Array.from({ length: 8 }, () => once))).toEqual({
      passed: 8,
      of: 8,
    })
    // As 8 of 8 on one case would.
    expect(share(average([once, once]))).toBe("100% (34 to 100%)")
  })

  it("gives each rate the same weight, and no more certainty than its fewest trials allow", () => {
    const rates = [
      { passed: 1, of: 2 },
      { passed: 18, of: 18 },
    ]
    expect(average(rates)).toEqual({ passed: 3, of: 4 })
  })
})

it("spreads measurements by Student's t, and cannot from one", () => {
  // Mean 3, standard error sqrt(2.5 / 5), t(0.975, 4) = 2.776.
  const found = spread([1, 2, 3, 4, 5])
  expect(found?.mean).toBe(3)
  expect(found?.low).toBeCloseTo(3 - 2.776 * Math.sqrt(0.5), 2)
  expect(found?.high).toBeCloseTo(3 + 2.776 * Math.sqrt(0.5), 2)
  expect(spread([1])).toBeUndefined()
})

it("pools the limits of a claim's cases, each counting once", () => {
  const half = [
    { passed: 5, of: 10 },
    { passed: 10, of: 10 },
  ] as const
  const one = change(...half)
  expect(pooled([half])).toEqual(one)
  // Two alike vary by the square root of a half as much.
  const two = pooled([half, half])
  expect(two.mean).toBe(0.5)
  expect(two.mean - two.low).toBeCloseTo((0.5 - one.low) / Math.SQRT2, 10)
  expect(two.high - two.mean).toBeCloseTo((one.high - 0.5) / Math.SQRT2, 10)
})
