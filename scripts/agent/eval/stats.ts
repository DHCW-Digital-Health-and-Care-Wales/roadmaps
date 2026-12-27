/** The suite's statistics, and how each figure is written. Rates and limits are shares of one, and limits are 95%. */

/** Trials passed, of those that passed or failed. For a mean of several, not whole numbers. */
export interface Count {
  passed: number
  of: number
}
interface Interval {
  mean: number
  low: number
  high: number
}

const z = 1.96

export const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length

/** A pass rate with Wilson's limits. */
export function wilson({ passed, of }: Count): Interval {
  const rate = passed / of
  const scale = 1 + z ** 2 / of
  const middle = rate + z ** 2 / (2 * of)
  const half = z * Math.sqrt((rate * (1 - rate)) / of + (z / (2 * of)) ** 2)
  return {
    mean: rate,
    low: (middle - half) / scale,
    high: (middle + half) / scale,
  }
}

/**
 * The mean of several pass rates, as the count that tells as much: 8 cases passed once each say what 8 of 8 would. No
 * mix of true rates varies more than equal ones (Hoeffding, 1956), so its limits hold. All count for as many trials as
 * the least tried.
 */
export function average(counts: readonly Count[]): Count {
  const rate = mean(counts.map(({ passed, of }) => passed / of))
  const of = counts.length * Math.min(...counts.map((count) => count.of))
  return { passed: rate * of, of }
}

/** How much better B does than A, its limits built from Wilson's for each (Newcombe's tenth method, 1998). */
export function change(from: Count, to: Count): Interval {
  const [a, b] = [wilson(from), wilson(to)]
  const gain = b.mean - a.mean
  return {
    mean: gain,
    low: gain - Math.hypot(b.mean - b.low, a.high - a.mean),
    high: gain + Math.hypot(b.high - b.mean, a.mean - a.low),
  }
}

/** How one arm did in a case, then how another did. */
export type Pair = readonly [from: Count, to: Count]
/** The mean of the changes in several cases, as a claim about them all has it, with their limits pooled. */
export function pooled(pairs: readonly Pair[]): Interval {
  const each = pairs.map(([from, to]) => change(from, to))
  const gain = mean(each.map((one) => one.mean))
  const off = (side: "low" | "high") =>
    Math.hypot(...each.map((one) => one[side] - one.mean)) / each.length
  return { mean: gain, low: gain - off("low"), high: gain + off("high") }
}

/** Student's t at 0.975, by degrees of freedom from one. */
const t = [
  12.71, 4.3, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26, 2.23, 2.2, 2.18,
]

/** The mean of one measurement for each behaviour, with Student's t limits. One alone has none. */
export function spread(values: readonly number[]): Interval | undefined {
  const free = values.length - 1
  if (free < 1) return undefined
  const middle = mean(values)
  const squares = values.reduce((sum, value) => sum + (value - middle) ** 2, 0)
  const half = (t[free - 1] ?? 2.16) * Math.sqrt(squares / free / values.length)
  return { mean: middle, low: middle - half, high: middle + half }
}

const hundredths = (share: number) =>
  Math.round(Math.min(1, Math.max(-1, share)) * 100)
const signed = (share: number) =>
  `${hundredths(share) > 0 ? "+" : ""}${String(hundredths(share))}`
const limits = (count: Count) => {
  const { low, high } = wilson(count)
  return `(${String(hundredths(low))} to ${String(hundredths(high))}%)`
}

/** "9/10 (60 to 98%)", or a dash where no trial gave a result. */
export const passes = (count: Count) =>
  count.of > 0
    ? `${String(count.passed)}/${String(count.of)} ${limits(count)}`
    : "-"

/** The same for a mean: "90% (60 to 98%)". */
export const share = (count: Count) =>
  count.of > 0
    ? `${String(hundredths(count.passed / count.of))}% ${limits(count)}`
    : "-"

/** "+50 points (+28 to +67)", or a dash where a case gave either arm no result. */
export function points(...pairs: readonly Pair[]) {
  if (!pairs.flat().every(({ of }) => of > 0)) return "-"
  const { mean, low, high } = pooled(pairs)
  return `${signed(mean)} points (${signed(low)} to ${signed(high)})`
}

/** B's cost over A's, from the logarithms of several such: "x1.04 (0.97 to 1.12)", bare for one, or a dash for none. */
export function ratio(logs: readonly number[]) {
  const times = (log: number) => Math.exp(log).toFixed(2)
  const found = spread(logs)
  const words = found ? [`(${times(found.low)} to ${times(found.high)})`] : []
  return logs.length > 0 ? [`x${times(mean(logs))}`, ...words].join(" ") : "-"
}
