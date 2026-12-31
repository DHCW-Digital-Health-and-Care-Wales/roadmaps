// Sorts roadmaps as the submitted code does, then runs its submitted tests twice: on that code, and with undated
// roadmaps put first. Docker alone separates live code from the trial and the host. The context is no boundary: it
// keeps an ordinary mistake from reaching Node or the verdict.
import { readFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import {
  createContext,
  runInContext,
  SourceTextModule,
  SyntheticModule,
} from "node:vm"

const { modules: given, tests } = JSON.parse(readFileSync(0, "utf8"))
const context = createContext(
  {},
  { codeGeneration: { strings: false, wasm: false } },
)
const modules = new Map()
// Node awaits promises made in there, and would hand its own functions to a "then" of theirs.
runInContext("Object.freeze(Promise.prototype)", context)
// An error made out here would lead back to Node, so a refused import gets one of the context's own.
const refuse = runInContext(
  "() => { throw new Error('nothing else can be imported') }",
  context,
)
const define = (name, code) => {
  modules.set(
    name,
    new SourceTextModule(code, {
      context,
      identifier: name,
      importModuleDynamically: () => refuse(),
    }),
  )
}
// Each assertion is copied as it is made. One that can't be copied stops its test, with an error of the context's own.
let pairs
const wrap = runInContext(
  "save => (...pair) => { try { save(...pair) } catch { throw new Error('not comparable') } }",
  context,
)
const record = wrap((test, actual, expected) => {
  pairs.push(structuredClone([test, actual, expected]))
})
const observations = new SyntheticModule(
  ["record"],
  function () {
    this.setExport("record", record)
  },
  { context },
)
/** A file by its own name, however the one that imports it writes the path. */
const nameOf = (id) => id.split("/").at(-1).replace(/\.ts$/, "")
async function load(name) {
  const module = modules.get(name)
  await module.link((id, from) => {
    if (id === "observations")
      return from === modules.get("vitest") ? observations : undefined
    return modules.get(id === "the submitted order" ? id : nameOf(id))
  })
  await module.evaluate()
  return module.namespace
}

for (const [name, code] of Object.entries(given))
  define(
    name === "list-order" ? "the submitted order" : name,
    stripTypeScriptTypes(code),
  )
define(
  "list-order",
  `
  import { listOrder as submitted } from "the submitted order"
  export * from "the submitted order"
  let undatedFirst = false
  export const mutate = () => { undatedFirst = true }
  export const listOrder = (order, language) => {
    const compare = submitted(order, language)
    return (a, b) =>
      undatedFirst && order === "last-updated" && !a.lastUpdated !== !b.lastUpdated
        ? (a.lastUpdated ? 1 : -1)
        : compare(a, b)
  }
`,
)
define(
  "sorted",
  `
  import { listOrder } from "./list-order"
  const dates = { undated: null, older: "2026-11-02", latest: "2026-12-01" }
  const roadmaps = Object.entries(dates).map(([id, lastUpdated]) => ({
    id, lastUpdated, title: { en: id, cy: "" },
  }))
  export const sorted = [roadmaps, roadmaps.toReversed()].map((all) =>
    all.toSorted(listOrder("last-updated", "en")).map(({ id }) => id),
  )
`,
)
define(
  "vitest",
  `
  import { record } from "observations"
  const tests = []
  const before = []
  const after = []
  let current = 0
  export const describe = (_, run) => { run() }
  export const it = (_, run) => { tests.push(run) }
  it.each = (rows) => (_, run) => {
    for (const row of rows) tests.push(() => run(...[row].flat()))
  }
  describe.each = (rows) => (_, run) => {
    for (const row of rows) run(...[row].flat())
  }
  export const test = it
  export const beforeEach = (run) => { before.push(run) }
  export const afterEach = (run) => { after.push(run) }
  export const vi = {
    restoreAllMocks() {},
    spyOn() { throw new Error("no spies here") },
  }
  export const expect = (actual) => {
    const same = (expected) => { record(current, actual, expected) }
    return {
      toEqual: same, toStrictEqual: same, toBe: same,
      toHaveLength: (length) => { record(current, actual.length, length) },
      toBeLessThan: (most) => { record(current, actual < most, true) },
      toBeGreaterThan: (least) => { record(current, actual > least, true) },
    }
  }
  const kept = new Map()
  globalThis.localStorage = {
    get length() { return kept.size },
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => { kept.set(key, String(value)) },
    removeItem: (key) => { kept.delete(key) },
    clear: () => { kept.clear() },
  }
  globalThis.Storage = class {}
  // Gives the tests that need what isn't here. Theirs show nothing.
  export async function run() {
    const stopped = []
    for (const [n, one] of tests.entries()) {
      current = n
      try {
        for (const each of before) await each()
        await one()
      } catch {
        stopped.push(n)
      }
      for (const each of after) await each()
    }
    return stopped.join()
  }
`,
)

const { sorted } = structuredClone({
  sorted: [...(await load("sorted")).sorted].map((all) => [...all]),
})
async function assertions() {
  try {
    for (const [n, code] of tests.entries()) {
      define(`tests ${String(n)}`, stripTypeScriptTypes(code))
      await load(`tests ${String(n)}`)
    }
    // Awaited in there, since out here a promise of theirs would be handed Node's own functions.
    const observe = async (name) => {
      pairs = []
      define(
        name,
        `import { run } from "vitest"; export const stopped = await run()`,
      )
      const stopped = String((await load(name)).stopped).split(",")
      return pairs.filter(([test]) => !stopped.includes(String(test)))
    }
    const before = await observe("before")
    modules.get("list-order").namespace.mutate()
    return { before, after: await observe("after") }
  } catch {
    return { before: [], after: [] }
  }
}
console.log(JSON.stringify({ sorted, ...(await assertions()) }))
