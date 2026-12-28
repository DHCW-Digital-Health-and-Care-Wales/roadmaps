import { readFileSync } from "node:fs"
import { join } from "node:path"

import {
  listRepositoryFiles,
  maskSkippedProse,
  ROOT,
} from "../../build/markdown-helpers.ts"

const proposals = "docs/analysis/agent-experiments/"
const summaries = "docs/analysis/delivery-runs/"
const statuses = ["Proposed", "Ready", "Running", "Parked", "Closed"]

interface Observation {
  date: string
  kind: string
  sources: string[]
}

function proposal(path: string, body: string) {
  const slug = path.slice(proposals.length, -3)
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
    throw new Error(`${path}: expected a stable kebab-case slug`)

  const lines = body.split(/\r?\n/)
  const metadata = body.split(/^## /m, 1)[0] ?? ""
  const fields = metadata.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)
  function field(prefix: string) {
    const matches = fields.filter((line) => line.startsWith(prefix))
    const value = matches[0]?.slice(prefix.length).trim()
    if (matches.length !== 1 || !value || value.startsWith("<"))
      throw new Error(`${path}: expected one value for ${prefix}`)
    return value
  }

  const status = field("- Status: ")
  if (!statuses.includes(status))
    throw new Error(`${path}: invalid status ${status}`)
  const reviewed = field("- Reviewed: ")
  const question = field("# ")
  const details = ["Role", "Impact", "Development", "Estimate"].map((name) => {
    const prefix = `- ${name}: `
    return prefix + field(prefix)
  })
  for (const heading of ["Hypothesis", "Test", "Outcomes and decisions"]) {
    if (!lines.includes("## " + heading))
      throw new Error(`${path}: missing ${heading}`)
  }
  return {
    slug,
    path,
    status,
    question,
    details,
    reviewed: new Set(reviewed === "none" ? [] : reviewed.split(/,\s*/)),
    observations: new Map<string, Observation>(),
    body: lines
      .filter((line) => !line.trimStart().startsWith("- [experiment:"))
      .join("\n")
      .trim(),
  }
}

type Proposal = ReturnType<typeof proposal>

function collect(records: Map<string, Proposal>, path: string, body: string) {
  const prose = maskSkippedProse(body)
  const backlog = path.startsWith("docs/backlog/")
  let inDelivery = !backlog
  for (const [index, line] of prose.split("\n").entries()) {
    if (backlog && /^#{1,2}\s/.test(line))
      inDelivery = /^## Delivery(?: _\(.*\)_)?\s*$/.test(line)
    if (!inDelivery || !line.trimStart().startsWith("- [experiment:")) continue
    const source = `${path}:${String(index + 1)}`
    const [header = "", ...fields] = line
      .trim()
      .split("|")
      .map((s) => s.trim())
    const [, slug = "", date = "", key = "", kind = ""] =
      /^- \[experiment:([a-z0-9-]+)\] (\d{4}-\d\d-\d\d) ([\w-]+\/[a-z0-9-]+) (support|counter)$/.exec(
        header,
      ) ?? []
    if (
      !slug ||
      fields.length !== 6 ||
      fields.some((s) => !s || s.includes("[experiment:")) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      throw new Error(`${source}: malformed experiment observation`)
    const record = records.get(slug)
    if (!record || (path.startsWith(proposals) && path !== record.path))
      throw new Error(`${source}: unknown or misplaced experiment ${slug}`)
    const entry = record.observations.get(key) ?? { date, kind, sources: [] }
    if (entry.date !== date || entry.kind !== kind)
      throw new Error(`${source}: conflicting observation for ${slug} ${key}`)
    entry.sources.push(`${source} ${fields.join(" | ")}`)
    record.observations.set(key, entry)
  }
}

function render(record: Proposal, detail: boolean) {
  const { slug, status, question, observations, reviewed } = record
  const entries = [...observations].sort(([, a], [, b]) =>
    b.date.localeCompare(a.date),
  )
  const tasks = new Set(entries.map(([key]) => key.split("/")[0]))
  const count = (kind: string) =>
    String(entries.filter(([, item]) => item.kind === kind).length)
  const fresh = entries.filter(([key]) => !reviewed.has(key))
  const stats = `Delivery tasks ${String(tasks.size)} · support ${count("support")} · counter ${count("counter")} · latest ${entries[0]?.[1].date ?? "none"} · new ${String(fresh.length)}`
  if (!detail)
    return [`${status}  ${slug}  ${question}`, ...record.details, stats].join(
      "\n",
    )
  return [
    record.path,
    record.body,
    stats,
    ...entries.map(([key, item]) =>
      [
        `${item.date} ${key} ${item.kind}${reviewed.has(key) ? "" : " (new)"}`,
        ...item.sources,
      ].join("\n"),
    ),
  ].join("\n\n")
}

function sourceKind(path: string) {
  if (!path.endsWith(".md") || path.endsWith("/_template.md")) return
  if (
    path.startsWith(summaries) ||
    /^docs\/backlog\/.*\/(STY|CHO|DEF)-\d{3}-/.test(path)
  )
    return "delivery"
  if (
    path.startsWith(proposals) &&
    path !== proposals + "README.md" &&
    !path.slice(proposals.length).includes("/")
  )
    return "proposal"
  return undefined
}

function readRecords(files: Map<string, string>) {
  const records = new Map<string, Proposal>()
  for (const [path, body] of files) {
    if (sourceKind(path) !== "proposal") continue
    const record = proposal(path, body)
    records.set(record.slug, record)
  }
  for (const [path, body] of files) {
    if (body.includes("[experiment:") && sourceKind(path))
      collect(records, path, body)
  }
  for (const record of records.values()) {
    for (const key of record.reviewed) {
      if (!record.observations.has(key))
        throw new Error(`${record.path}: missing reviewed observation ${key}`)
    }
  }
  return records
}

export function experiments(files: Map<string, string>, selected?: string) {
  const records = readRecords(files)
  if (selected !== undefined) {
    const record = records.get(selected)
    if (!record) throw new Error(`Unknown experiment: ${selected}`)
    return render(record, true)
  }
  return [...records.values()]
    .sort(
      (a, b) =>
        statuses.indexOf(a.status) - statuses.indexOf(b.status) ||
        a.slug.localeCompare(b.slug),
    )
    .map((record) => render(record, false))
    .join("\n\n")
}

if (import.meta.main) {
  try {
    if (process.argv.length > 3)
      throw new Error("Usage: pnpm experiments [slug]")
    const files = listRepositoryFiles(
      proposals,
      summaries,
      "docs/backlog",
    ).filter(sourceKind)
    console.log(
      experiments(
        new Map(
          files.map((path) => [path, readFileSync(join(ROOT, path), "utf8")]),
        ),
        process.argv[2],
      ),
    )
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
