/**
 * Reads a tenant's published roadmaps from the public read API (ADR-017, _The public
 * read_) into the snapshot's shape (`Roadmap`, src/lib/types.ts), for
 * `ROADMAPS_SOURCE=api` (STY-158). The answer is untrusted network input: the read is
 * bounded in time and size, refuses redirects, and is checked against the API's
 * generated schema before it is mapped; any failure throws, so the sync writes nothing.
 */
import {
  type LocalisedTextResponse,
  type PublicOrganisationResponse,
  type PublicRoadmapItemResponse,
  type PublicRoadmapResponse,
  type PublicRoadmapsResponse,
  zPublicRoadmapsResponse,
} from "@roadmaps/api-types/public"
import { levelOf, settleLevels } from "../src/lib/outline.ts"
import {
  DEFAULT_COLOUR,
  type Localised,
  type OrganisationRef,
  type OutlineLine,
  type Outlines,
  PLACEMENT_IDS,
  type Roadmap,
  type RoadmapItem,
} from "../src/lib/types.ts"

export interface ReadLimits {
  /** How long the whole read may take, headers and body, in milliseconds. */
  timeoutMs: number
  /** The most bytes the body may hold, counted as it streams. */
  maxBytes: number
}

const API_LIMITS: ReadLimits = {
  timeoutMs: 15_000,
  maxBytes: 10 * 1024 * 1024,
}

const EMPTY: Localised = { en: "", cy: "" }

const localised = (text: LocalisedTextResponse): Localised => ({
  en: text.en,
  cy: text.cy ?? "",
})

const orEmpty = (text: LocalisedTextResponse | null): Localised =>
  text ? localised(text) : EMPTY

const orAbsent = (text: LocalisedTextResponse | null): Localised | undefined =>
  text ? localised(text) : undefined

/**
 * One language's details: canonical hyphen-per-level text (ADR-015, _STY-135 to
 * STY-138 amendments_), one line per `\n`. Blank lines are dropped and levels settled
 * as the site reads any outline, so text the canonical form does not allow still
 * makes an outline the snapshot admits.
 */
function outline(text: string | null | undefined): OutlineLine[] {
  const lines = (text ?? "")
    .split("\n")
    .map((line) => ({
      level: levelOf(line),
      text: line.replace(/^-*/, "").trim(),
    }))
    .filter((line) => line.text !== "")
  const levels = settleLevels(lines.map((line) => line.level))
  return lines.map((line, index) => ({
    text: line.text,
    level: levels[index] ?? 0,
  }))
}

/** An item's details, an outline per language; none when the English is blank. */
function details(text: LocalisedTextResponse | null): Outlines | undefined {
  const en = outline(text?.en)
  return en.length > 0 ? { en, cy: outline(text?.cy) } : undefined
}

// The API has no Welsh short name yet (STY-158 D5): Welsh pages show the English
// one, marked as English where it is rendered.
const organisationRef = (
  organisation: PublicOrganisationResponse,
): OrganisationRef => ({
  key: organisation.key,
  code: organisation.code,
  shortName: { en: organisation.shortName, cy: "" },
  name: localised(organisation.name),
  national: organisation.national,
})

function toItem(item: PublicRoadmapItemResponse): RoadmapItem {
  return {
    title: localised(item.title),
    description: orEmpty(item.description),
    outcome: orAbsent(item.expectedOutcome),
    phase: orAbsent(item.phase),
    tags:
      item.tags.length > 0
        ? item.tags.map((tag) => localised(tag.name))
        : undefined,
    details: details(item.details),
    organisations:
      item.organisations.length > 0
        ? item.organisations.map((organisation) => organisation.key)
        : undefined,
  }
}

function toRoadmap(roadmap: PublicRoadmapResponse): Roadmap {
  const items = Object.fromEntries(
    PLACEMENT_IDS.map((placement) => [placement, [] as RoadmapItem[]]),
  ) as Roadmap["items"]
  // Each organisation once, as the first item to name it gives it.
  const organisations = new Map<string, OrganisationRef>()
  for (const item of roadmap.items) {
    items[item.placement].push(toItem(item))
    for (const organisation of item.organisations) {
      if (!organisations.has(organisation.key)) {
        organisations.set(organisation.key, organisationRef(organisation))
      }
    }
  }
  return {
    slug: roadmap.slug,
    // The API has no sheet: its name for a roadmap is its slug.
    sheetName: roadmap.slug,
    meta: {
      title: localised(roadmap.title),
      category: roadmap.category
        ? {
            key: roadmap.category.key,
            name: localised(roadmap.category.name),
            position: roadmap.category.position,
          }
        : null,
      family: orEmpty(roadmap.family?.name ?? null),
      statusLabel: orEmpty(roadmap.statusLabel),
      lastUpdated: roadmap.lastUpdated ?? "",
      colour: roadmap.family?.colour ?? DEFAULT_COLOUR,
      vision: orEmpty(roadmap.vision),
      serviceDescription: orEmpty(roadmap.serviceDescription),
      productLead: roadmap.productLead ?? "",
    },
    organisations: [...organisations.values()],
    items,
  }
}

/**
 * The API's answer as the snapshot's roadmaps. Its licence is left out: the site
 * adds its own pinned licence to each `roadmap.json` (`roadmapJson()`), so no
 * source's text reaches the attribution (STY-160).
 */
export const toSnapshot = (response: PublicRoadmapsResponse): Roadmap[] =>
  response.roadmaps.map(toRoadmap)

const isJson = (type: string | null) =>
  type?.split(";")[0]?.trim().toLowerCase() === "application/json"

/** The body's bytes, refusing more than `maxBytes` as they arrive. */
async function readCapped(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<Uint8Array> {
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      throw new Error(`The API's answer is over ${String(maxBytes)} bytes`)
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

/** The JSON at `url`, read within `limits`; throws on anything else. */
async function readJson(url: URL, limits: ReadLimits): Promise<unknown> {
  const signal = AbortSignal.timeout(limits.timeoutMs)
  try {
    const response = await fetch(url, {
      redirect: "error",
      credentials: "omit",
      headers: { Accept: "application/json" },
      signal,
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`The API answered ${String(response.status)}, not 2xx`)
    }
    if (!response.body) {
      throw new Error(
        `The API answered ${String(response.status)} with no body`,
      )
    }
    if (!isJson(response.headers.get("content-type"))) {
      await response.body.cancel()
      throw new Error("The API's answer is not JSON (its Content-Type)")
    }
    const bytes = await readCapped(response.body, limits.maxBytes)
    try {
      return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
    } catch {
      throw new Error("The API's answer is not well-formed JSON")
    }
  } catch (error) {
    if (signal.aborted) {
      throw new Error(
        `The API did not answer within ${String(limits.timeoutMs)} ms`,
        { cause: error },
      )
    }
    if (error instanceof TypeError) {
      // fetch's own failure: no connection, a refused redirect, a broken stream.
      throw new Error(`Could not reach the API at ${url.origin}`, {
        cause: error,
      })
    }
    throw error
  }
}

/**
 * A tenant's published roadmaps from the API at `url`, in the snapshot's shape.
 * Throws on a refusal, an answer that is not the schema's, another tenant's answer or
 * no roadmap at all, which would otherwise publish an empty site.
 */
export async function fetchApiRoadmaps(
  url: URL,
  tenantSlug: string,
  limits: ReadLimits = API_LIMITS,
): Promise<Roadmap[]> {
  const parsed = zPublicRoadmapsResponse.safeParse(await readJson(url, limits))
  if (!parsed.success) {
    // Paths and codes alone: an issue's message can quote the answer's values.
    // (validateSnapshot quotes the few it names escaped.)
    const issues = parsed.error.issues
      .slice(0, 20)
      .map((issue) => `  ${issue.path.join(".")}: ${issue.code}`)
    throw new Error(
      `The API's answer does not match its schema:\n${issues.join("\n")}`,
    )
  }
  if (parsed.data.tenant.slug !== tenantSlug) {
    throw new Error(`The API answered for another tenant than ${tenantSlug}`)
  }
  if (parsed.data.roadmaps.length === 0) {
    throw new Error(
      `No published roadmaps for ${tenantSlug}; refusing to overwrite the snapshot.`,
    )
  }
  return toSnapshot(parsed.data)
}
