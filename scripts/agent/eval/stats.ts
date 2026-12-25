/** The suite's statistics, a function for each formula, and how each is written. Rates and limits are shares of one. */

/** Trials passed, of those that passed or failed. */
export interface Count {
  passed: number
  of: number
}
/** A figure and its 95% limits, unless it is said to have others. */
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

/** How much better B does than A over named cases: the mean difference, its limits built from Wilson's. */
export function claim(cases: readonly { a: Count; b: Count }[]): Interval {
  const rates = cases.map(({ a, b }) => ({ a: wilson(a), b: wilson(b) }))
  const gain = mean(rates.map(({ a, b }) => b.mean - a.mean))
  const reach = (parts: number[]) =>
    Math.sqrt(parts.reduce((sum, part) => sum + part ** 2, 0)) / cases.length
  return {
    mean: gain,
    low:
      gain -
      reach(rates.flatMap(({ a, b }) => [b.mean - b.low, a.high - a.mean])),
    high:
      gain +
      reach(rates.flatMap(({ a, b }) => [b.high - b.mean, a.mean - a.low])),
  }
}

/** The mean of one value for each behaviour, with Student's t limits: 0.975 gives 95%, 0.95 gives 90%. */
export function spread(
  values: readonly number[],
  quantile = 0.975,
): Interval | undefined {
  if (values.length < 2) return undefined
  const middle = mean(values)
  const free = values.length - 1
  const variance =
    values.reduce((sum, value) => sum + (value - middle) ** 2, 0) / free
  const half = tQuantile(quantile, free) * Math.sqrt(variance / values.length)
  return { mean: middle, low: middle - half, high: middle + half }
}

/** The highest true rate that `seen` in `of` leaves likely: Clopper and Pearson's one-sided 95% limit. */
export function upperLimit(seen: number, of: number) {
  // The chance of more than `seen`, from a binomial's terms.
  const more = (rate: number) => {
    let term = (1 - rate) ** of
    let fewer = term
    for (let i = 0; i < seen; i++) {
      term *= ((of - i) / (i + 1)) * (rate / (1 - rate))
      fewer += term
    }
    return 1 - fewer
  }
  return seen >= of ? 1 : solve(more, 0.95, 1)
}

/** Student's t. Where t is the root of `free` times an angle's tangent, its density is a power of the cosine. */
export function tQuantile(quantile: number, free: number) {
  const steps = 2000
  const area = (angle: number) => {
    let sum = 0
    for (let i = 0; i < steps; i++)
      sum += Math.cos(((i + 0.5) * angle) / steps) ** (free - 1)
    return (sum * angle) / steps
  }
  const right = Math.PI / 2
  const angle = solve(area, (2 * quantile - 1) * area(right), right)
  return Math.sqrt(free) * Math.tan(angle)
}

/** Where a rising function reaches `want`, between nought and `high`. */
function solve(rising: (x: number) => number, want: number, high: number) {
  let low = 0
  for (let step = 0; step < 60; step++) {
    const middle = (low + high) / 2
    if (rising(middle) < want) low = middle
    else high = middle
  }
  return (low + high) / 2
}

const hundredths = (share: number) =>
  Math.round(Math.min(1, Math.max(-1, share)) * 100)
const signed = (share: number) =>
  `${hundredths(share) > 0 ? "+" : ""}${String(hundredths(share))}`

export const percent = (share: number) => `${String(hundredths(share))}%`
const between = ({ low, high }: Interval) =>
  `(${String(hundredths(Math.max(0, low)))} to ${percent(high)})`

/** "9/10 (60 to 98%)", or a dash where no trial gave a result. */
export const passes = (count: Count) =>
  count.of > 0
    ? `${String(count.passed)}/${String(count.of)} ${between(wilson(count))}`
    : "-"

/** The mean of the behaviours' rates: "73% (60 to 86%)", bare for one behaviour, or a dash for none. */
export function average(rates: readonly number[]) {
  const limits = spread(rates)
  const words = limits ? [between(limits)] : []
  return rates.length > 0 ? [percent(mean(rates)), ...words].join(" ") : "-"
}

/** "+50 points (+28 to +67)" */
export const points = ({ mean, low, high }: Interval) =>
  `${signed(mean)} points (${signed(low)} to ${signed(high)})`

/** B's cost over A's, from the logarithms of several such: "x1.04 (0.97 to 1.12)", bare for one, or a dash for none. */
export function ratio(logs: readonly number[]) {
  const times = (log: number) => Math.exp(log).toFixed(2)
  const limits = spread(logs)
  const words = limits
    ? [`(${times(limits.low)} to ${times(limits.high)})`]
    : []
  return logs.length > 0 ? [`x${times(mean(logs))}`, ...words].join(" ") : "-"
}
