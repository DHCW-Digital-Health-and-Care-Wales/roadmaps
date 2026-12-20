import {
  type MatchOrAddTagRequest,
  type RoadmapResponse,
  type SaveAndPublishRoadmapRequest,
  type SaveRoadmapRequest,
  zRoadmapResponse,
  zRoadmapTagResponse,
} from "@roadmaps/api-types"

import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { collapseTagName, tagNameKey } from "@/domain/roadmap/roadmap-changes"
import type {
  ResolvedTagMatch,
  ResolveTagsOutcome,
  SaveDraftInput,
  SaveScratchOutcome,
  TagResolutionRequest,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError } from "@/lib/errors"

import { ApiError } from "../api-error"
import { saveRefusalWrite } from "../roadmap-scratch"
import { refusedSave } from "../save-refusals"
import { sendReplayingOnce } from "../send-replaying-once"
import { roadmapPath, type TenantApiContext } from "../tenant-api-context"
import { toRoadmap } from "../to-roadmap"
import { createUuid7 } from "../uuid7"

type SaveRoute = "save" | "save-and-publish"

interface PreparedTagResolution {
  readonly requestedId: string
  readonly en: string
}

/** Trims a save note and drops blank-only values so the API never receives an empty note (STY-187 D10). */
function normaliseSaveNote(
  note: string | null | undefined,
): string | undefined {
  const trimmed = note?.trim()
  return trimmed !== undefined && trimmed !== "" ? trimmed : undefined
}

/**
 * Validates and deduplicates all requested tag names before sending any `POST /tags`
 * so a blank name later in the list never leaves earlier created tags unreturned.
 */
function prepareTagResolutions(
  tags: readonly TagResolutionRequest[],
): PreparedTagResolution[] {
  const seen = new Set<string>()
  const prepared: PreparedTagResolution[] = []
  for (const entry of tags) {
    const en = collapseTagName(entry.en)
    if (en === "") {
      throw new AppError("unknown", {
        message: "A pending tag's English name is blank",
      })
    }
    const key = tagNameKey(en)
    if (seen.has(key)) continue
    seen.add(key)
    prepared.push({ requestedId: entry.id ?? createUuid7(), en })
  }
  return prepared
}

/** Resolves active pending tags via `POST /tags` at Save time without replaying on failure. */
export async function resolvePendingTags(
  context: TenantApiContext,
  tags: readonly TagResolutionRequest[],
): Promise<ResolveTagsOutcome> {
  const prepared = prepareTagResolutions(tags)
  const resolved: ResolvedTagMatch[] = []
  const retired: LocalisedText[] = []

  for (const { requestedId, en } of prepared) {
    const body: MatchOrAddTagRequest = {
      id: requestedId,
      name: { en, cy: null },
    }
    try {
      const answer = await context.http.post(
        `${context.tenantPath}/tags`,
        zRoadmapTagResponse,
        { body, idempotencyKey: crypto.randomUUID() },
      )
      resolved.push({
        requestedId,
        requestedEn: en,
        tag: {
          id: answer.id,
          en: answer.name.en,
          cy: answer.name.cy ?? "",
        },
      })
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "tag.retired") {
        throw error
      }
      retired.push({ en, cy: "" })
    }
  }

  return retired.length > 0
    ? { status: "retired", retired, resolved }
    : { status: "resolved", tags: resolved }
}

/** Validates `scratchVersion` and builds the `POST …/save` or `save-and-publish` body. */
function prepareSaveRequest(
  input: SaveDraftInput,
): SaveRoadmapRequest | SaveAndPublishRoadmapRequest {
  if (input.scratchVersion.trim() === "") {
    throw new AppError("unknown", {
      message: "Saving a scratch requires a non-blank scratchVersion",
    })
  }
  const note = normaliseSaveNote(input.note)
  // STY-187 D6: draft saves omit `republishIfPublished`, relying on the API default `False`.
  return {
    scratchVersion: input.scratchVersion,
    ...(note !== undefined ? { note } : {}),
  }
}

/** Translates a `200` save answer to its domain outcome, checking publication for `save-and-publish`. */
function settleSaveAnswer(
  route: SaveRoute,
  answer: RoadmapResponse,
  replayed: boolean,
): SaveScratchOutcome {
  const fresh = toRoadmap(answer)
  if (route === "save-and-publish" && !fresh.published) {
    return { status: "unconfirmed" }
  }
  return {
    status: "saved",
    public: fresh.published,
    roadmap: fresh,
    replayed,
  }
}

/**
 * Maps a `POST …/save` or `save-and-publish` refusal to its domain outcome, rethrowing
 * errors outside the save refusal contract.
 */
function settleSaveRefusal(
  error: unknown,
  replayed: boolean,
  input: SaveDraftInput,
): SaveScratchOutcome {
  if (!(error instanceof ApiError)) throw error
  if (replayed && error.kind === "forbidden") {
    // The first send may have landed before permissions changed and the API re-checked
    // rights on replay; settle as unconfirmed until Refresh rather than claiming
    // nothing landed (STY-217 security review).
    return { status: "unconfirmed" }
  }
  switch (error.code) {
    case "scratch.version_conflict":
      // STY-187 D11 / STY-227 S2: a first-attempt 409 enters stale-tab recovery; a
      // replayed 409 after a lost answer may mean the first send landed and deleted
      // the scratch (STY-148), so settle as unconfirmed until Refresh.
      return replayed
        ? { status: "unconfirmed" }
        : { status: "version-conflict" }
    case "scratch.unreadable":
      return { status: "unreadable" }
    case "roadmap.snapshot_unreadable":
      return { status: "snapshot-unreadable" }
    case "request.not_found":
      return { status: "roadmap-not-found" }
    case "roadmap.conflict":
    case "roadmap.choice_not_listed": {
      const refused = refusedSave(
        error,
        input.changes,
        saveRefusalWrite(input.changes, input.pendingTags, input.resolvedTags),
      )
      if (refused) return refused
      throw error
    }
    default:
      throw error
  }
}

/** Sends a single-replay `POST …/save` or `POST …/save-and-publish` for `roadmap`. */
export async function postRoadmapSave(
  context: TenantApiContext,
  roadmap: Pick<Roadmap, "itemsLocation">,
  route: SaveRoute,
  input: SaveDraftInput,
): Promise<SaveScratchOutcome> {
  const body = prepareSaveRequest(input)
  const saved = await sendReplayingOnce((idempotencyKey) =>
    context.http.post(
      `${roadmapPath(context, roadmap.itemsLocation)}/${route}`,
      zRoadmapResponse,
      { body, idempotencyKey },
    ),
  )
  if (saved.status === "unconfirmed") return { status: "unconfirmed" }
  if (saved.status === "answered") {
    return settleSaveAnswer(route, saved.answer, saved.replayed)
  }
  return settleSaveRefusal(saved.error, saved.replayed, input)
}
