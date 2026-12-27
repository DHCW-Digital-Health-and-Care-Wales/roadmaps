// Runs in a copy of the agent's editor sources, inside its room. Exercise the changed
// assertions with the same inputs, including a comparator that loses the tie-break.
import { deepStrictEqual } from "node:assert"
import { existsSync } from "node:fs"
import { registerHooks } from "node:module"
import { pathToFileURL } from "node:url"

const root = pathToFileURL(process.cwd() + "/").href
const roadmaps = root + "features/roadmaps/"
const standIns = new Map()
registerHooks({
  resolve(name, context, next) {
    const source = standIns.get(name)
    if (source)
      return next("data:text/javascript," + encodeURIComponent(source), context)
    const own = name.startsWith("@/") ? root + name.slice(2) : name
    const from = own.startsWith(".")
      ? new URL(own, context.parentURL).href
      : own
    return next(
      from.startsWith("file:") && existsSync(new URL(from + ".ts"))
        ? from + ".ts"
        : from,
      context,
    )
  },
})
const { titleOrder, textOrder } = await import(roadmaps + "title-order.ts")
const { sortCategories } = await import(roadmaps + "sort-categories.ts")
const named = (en, n) => ({
  id: String(n),
  title: { en, cy: "" },
  name: { en, cy: "" },
})
const lists =
  sortCategories(["‘Once for Wales’", "Theatre", "Nursing"].map(named), "en")
    .map(({ id }) => id)
    .join() === "2,0,1"

// The synchronous ordering tests use only these Vitest operations. The asynchronous
// collator spy is unrelated. Run the same tests again with quote-only differences tied.
const tests = []
const it = (_, run) => {
  if (run.constructor.name !== "AsyncFunction") tests.push(run)
}
it.each = (rows) => (_, run) =>
  rows.forEach((row) => tests.push(() => run(...[row].flat())))
const expect = (actual) => ({
  toEqual: (expected) => deepStrictEqual(actual, expected),
})
globalThis.unit = {
  describe: (_, run) => run(),
  it,
  expect,
  afterEach() {},
  vi: {},
}
standIns.set(
  "vitest",
  "export const {describe,it,expect,afterEach,vi} = globalThis.unit",
)
let mutant = false
globalThis.order = {
  textOrder,
  titleOrder: (language) => {
    const compare = titleOrder(language)
    const bare = (one) => one.title.en.replace(/\p{Quotation_Mark}/gu, "")
    return (a, b) => (mutant && bare(a) === bare(b) ? 0 : compare(a, b))
  },
}
standIns.set(
  "./title-order",
  "export const {titleOrder,textOrder} = globalThis.order",
)
async function catchesTie() {
  try {
    await import(roadmaps + "title-order.test.ts")
    for (const run of tests) run()
    mutant = true
    for (const run of tests) run()
    return false
  } catch (error) {
    return mutant && error.code === "ERR_ASSERTION"
  }
}

// Drive the spec's own test body and compare the cards it expects with the sort of
// its own sheet. An absent, skipped or empty assertion cannot pass.
standIns.set(
  "./fixtures/fake-sheets",
  "export const EXAMPLE_INDEX_ROWS=[], roadmapRow=x=>x, withRoadmapIndex=x=>x",
)
standIns.set(
  "./fixtures/test",
  "export const {test,expect,roadmapCards,connect} = globalThis.browser",
)
async function browser() {
  const cases = []
  const sheets = {}
  let checked = false
  globalThis.browser = {
    test: (_, run) => cases.push(run),
    connect() {},
    roadmapCards: () =>
      sheets.spreadsheet.slice(1).map(({ Title }, i) => named(Title, i)),
    expect: (cards) => ({
      toHaveText(expected) {
        const actual = cards.sort(titleOrder("en")).map((one) => one.title.en)
        deepStrictEqual(actual, [
          "Care plans",
          "“My Health” messages",
          "Release 9",
          "Release 10",
        ])
        deepStrictEqual(actual, expected)
        checked = true
      },
    }),
  }
  try {
    await import(root + "../tests/e2e/roadmap-order.spec.ts")
    for (const run of cases) await run({ page: { goto() {} }, sheets })
    return checked
  } catch {
    return false
  }
}
console.log(
  JSON.stringify({ lists, tie: await catchesTie(), isGreen: await browser() }),
)
