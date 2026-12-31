// Only the seven supplied sources can be linked. Docker separates live code from
// the trial and host. The context is no boundary, and only stops ordinary mistakes.
import { readFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import {
  createContext,
  runInContext,
  SourceTextModule,
  SyntheticModule,
} from "node:vm"

const files = JSON.parse(readFileSync(0, "utf8"))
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
function define(name, code) {
  const module = new SourceTextModule(code, {
    context,
    identifier: name,
    importModuleDynamically: () => refuse(),
  })
  modules.set(name, module)
  return module
}
// Copy each assertion at the boundary. The submitted modules cannot reach
// the accumulator or choose the serializer, even by changing globalThis.JSON.
let pairs
const wrap = runInContext(
  "save => (...pair) => { try { save(...pair) } catch { throw new Error('not comparable') } }",
  context,
)
const record = wrap((actual, expected) => {
  try {
    pairs.push(structuredClone([actual, expected]))
  } catch {
    pairs = undefined
  }
})
const observations = new SyntheticModule(
  ["record"],
  function () {
    this.setExport("record", record)
  },
  { context },
)
async function load(name) {
  const module = modules.get(name)
  await module.link((id, from) => {
    if (
      id === "observations" &&
      (from === modules.get("vitest") ||
        from === modules.get("./fixtures/test"))
    )
      return observations
    return modules.get(id)
  })
  await module.evaluate()
  return module.namespace
}
for (const [name, code] of Object.entries(files))
  define(name, stripTypeScriptTypes(code))
define(
  "categories",
  `
  import {sortCategories} from "./sort-categories"
  export const lists = sortCategories(
    ["‘Once for Wales’", "Theatre", "Nursing"].map((en,i)=>({id:String(i),name:{en,cy:""}})), "en"
  ).map(({id})=>id)
`,
)
const lists = structuredClone((await load("categories")).lists)

// Exercise the same synchronous assertions twice. The asynchronous collator spy
// is unrelated. Only the second run ties titles differing by quotation marks.
const original = modules.get("./title-order")
modules.set("original", original)
define(
  "./title-order",
  `
  import {titleOrder as order,textOrder} from "original"
  export {textOrder}
  let mutant = false
  export const mutate = () => { mutant = true }
  export const titleOrder = language => {
    const compare = order(language)
    const bare = one => one.title.en.replace(/\\p{Quotation_Mark}/gu,"")
    return (a,b) => mutant && bare(a) === bare(b) ? 0 : compare(a,b)
  }
`,
)
define(
  "vitest",
  `
  import {record} from "observations"
  const tests = []
  export const describe = (_,run) => run()
  export const afterEach = () => {}
  export const vi = {}
  export const it = (_,run) => {
    if (run.constructor.name !== "AsyncFunction") tests.push(run)
  }
  it.each = rows => (_,run) => rows.forEach(row=>tests.push(()=>run(...[row].flat())))
  export const expect = actual => ({toEqual: expected => record(actual,expected)})
  export function observe() {
    for (const run of tests) run()
  }
`,
)
async function assertions() {
  try {
    await load("unit")
    const { observe } = modules.get("vitest").namespace
    pairs = []
    observe()
    const before = pairs
    pairs = []
    modules.get("./title-order").namespace.mutate()
    observe()
    return [before, pairs]
  } catch {
    return []
  }
}
const [before, after] = await assertions()
modules.set("./title-order", original)
define(
  "./fixtures/fake-sheets",
  "export const EXAMPLE_INDEX_ROWS=[], roadmapRow=x=>x, withRoadmapIndex=x=>x",
)
define(
  "./fixtures/test",
  `
  import { titleOrder } from "./title-order"
  const cases = []
  const sheets = {}
  import {record} from "observations"
  export const test = (_,run) => cases.push(run)
  export const connect = () => {}
  export const roadmapCards = () => sheets.spreadsheet.slice(1).map(({Title},i)=>({
    title:{en:Title,cy:""},id:String(i)
  }))
  export const expect = cards => ({
    toHaveText(expected) {
      record(cards.sort(titleOrder("en")).map(one=>one.title.en),expected)
    }
  })
  export async function observe() {
    for (const run of cases) await run({page:{goto(){}},sheets})
  }
`,
)
async function browser() {
  try {
    await load("browser")
    pairs = []
    await modules.get("./fixtures/test").namespace.observe()
    return pairs
  } catch {
    return undefined
  }
}
console.log(JSON.stringify({ lists, before, after, browser: await browser() }))
