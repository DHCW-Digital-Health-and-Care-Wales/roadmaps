import { describe, expect, it } from "vitest"

import { claim, spread, tQuantile, upperLimit, wilson } from "./stats.ts"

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

describe("claim", () => {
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
      const found = claim([
        { a: { passed: a, of: ofA }, b: { passed: b, of: ofB } },
      ])
      expect(found.mean).toBeCloseTo(b / ofB - a / ofA, 10)
      expect(found.low).toBeCloseTo(low, 3)
      expect(found.high).toBeCloseTo(high, 3)
    },
  )

  it("halves the reach of two equal cases by the root of two, as a mean of two does", () => {
    const one = { a: { passed: 3, of: 10 }, b: { passed: 9, of: 10 } }
    const single = claim([one])
    const double = claim([one, one])
    expect(double.mean).toBeCloseTo(single.mean, 10)
    expect(double.mean - double.low).toBeCloseTo(
      (single.mean - single.low) / Math.SQRT2,
      10,
    )
  })
})

// Any table of Student's t.
it.each([
  [0.975, 1, 12.706],
  [0.975, 2, 4.303],
  [0.975, 12, 2.179],
  [0.975, 30, 2.042],
  [0.95, 5, 2.015],
  [0.95, 12, 1.782],
])("gives the %f quantile of t on %i degrees", (quantile, free, t) => {
  expect(tQuantile(quantile, free)).toBeCloseTo(t, 3)
})

// The rate at which a binomial gives `seen` or fewer one time in twenty.
it.each([
  [0, 9, 0.283],
  [0, 10, 0.259],
  [1, 10, 0.394],
  [2, 10, 0.507],
  [1, 20, 0.216],
  [10, 10, 1],
])("puts the rate behind %i of %i below its limit", (seen, of, limit) => {
  expect(upperLimit(seen, of)).toBeCloseTo(limit, 3)
})

it("spreads behaviours by Student's t, and cannot from one", () => {
  // Mean 3, standard error sqrt(2.5 / 5), t(0.975, 4) = 2.776.
  const found = spread([1, 2, 3, 4, 5])
  expect(found?.mean).toBe(3)
  expect(found?.low).toBeCloseTo(3 - 2.776 * Math.sqrt(0.5), 3)
  expect(found?.high).toBeCloseTo(3 + 2.776 * Math.sqrt(0.5), 3)
  expect(spread([1])).toBeUndefined()
})
