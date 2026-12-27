// Only the seven supplied sources can be linked. Docker separates live code from
// the trial and host. A module context keeps Node APIs and verdicts out of scope.
import { readFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import { createContext, SourceTextModule } from "node:vm"

const files = JSON.parse(readFileSync(0, "utf8"))
const context = createContext(
  {},
  { codeGeneration: { strings: false, wasm: false } },
)
const modules = new Map()
function define(name, code) {
  const module = new SourceTextModule(code, { context, identifier: name })
  modules.set(name, module)
  return module
}
async function load(name) {
  const module = modules.get(name)
  await module.link((id) => modules.get(id))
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
const { lists } = await load("categories")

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
  const tests = []
  export const describe = (_,run) => run()
  export const afterEach = () => {}
  export const vi = {}
  export const it = (_,run) => {
    if (run.constructor.name !== "AsyncFunction") tests.push(run)
  }
  it.each = rows => (_,run) => rows.forEach(row=>tests.push(()=>run(...[row].flat())))
  let pairs
  export const expect = actual => ({toEqual: expected => pairs.push([actual,expected])})
  export function observe() {
    pairs = []
    for (const run of tests) run()
    return JSON.stringify(pairs)
  }
`,
)
async function assertions() {
  try {
    await load("unit")
    const { observe } = modules.get("vitest").namespace
    const before = observe()
    modules.get("./title-order").namespace.mutate()
    return [before, observe()]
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
  const pairs = []
  export const test = (_,run) => cases.push(run)
  export const connect = () => {}
  export const roadmapCards = () => sheets.spreadsheet.slice(1).map(({Title},i)=>({
    title:{en:Title,cy:""},id:String(i)
  }))
  export const expect = cards => ({
    toHaveText(expected) {
      pairs.push([cards.sort(titleOrder("en")).map(one=>one.title.en),expected])
    }
  })
  export async function observe() {
    for (const run of cases) await run({page:{goto(){}},sheets})
    return JSON.stringify(pairs)
  }
`,
)
async function browser() {
  try {
    await load("browser")
    return await modules.get("./fixtures/test").namespace.observe()
  } catch {
    return undefined
  }
}
console.log(JSON.stringify({ lists, before, after, browser: await browser() }))
