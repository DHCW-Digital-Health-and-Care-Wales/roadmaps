import {
  zRoadmapResponse,
  zRoadmapsResponse,
  type CreateRoadmapRequest,
  type RoadmapResponse,
} from "@roadmaps/api-types"

import { planListMatch, type MatchOutcome } from "@/domain/roadmap/list-match"
import {
  checkNewRoadmapInput,
  settleLostNewRoadmap,
  type NewRoadmapInput,
  type NewRoadmapOutcome,
} from "@/domain/roadmap/new-roadmap"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapChoiceField } from "@/domain/roadmap/roadmap-changes"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import { AppError, isAppError } from "@/lib/errors"

import { ApiError } from "../api-error"
import { zChoiceNotListedParams } from "../save-refusals"
import { toRoadmap } from "../to-roadmap"
import type { TenantApiContext } from "../tenant-api-context"
import { createUuid7 } from "../uuid7"

/**
 * The fields a new roadmap's `roadmap.choice_not_listed` names: at least one, and no
 * item, since a new roadmap has none. `null` for params outside that contract.
 */
function newRoadmapUnlistedFields(
  params: unknown,
): RoadmapChoiceField[] | null {
  const parsed = zChoiceNotListedParams.safeParse(params)
  return parsed.success &&
    parsed.data.fields.length > 0 &&
    parsed.data.items.length === 0
    ? parsed.data.fields
    : null
}

/**
 * What a refused create came to, when it was one of the outcomes the domain names: its
 * short name in use, or a choice no longer listed. `null` for any other refusal.
 */
function refusedNewRoadmap(error: unknown): NewRoadmapOutcome | null {
  if (!(error instanceof ApiError)) return null
  if (error.code === "roadmap.short_name_taken") {
    return { status: "short-name-taken" }
  }
  if (error.code !== "roadmap.choice_not_listed") return null
  const fields = newRoadmapUnlistedFields(error.params)
  if (!fields) {
    throw new AppError("invalid-response", {
      message:
        "Roadmaps API refusal roadmap.choice_not_listed is not a new roadmap's",
    })
  }
  return { status: "choice-not-listed", fields: [...new Set(fields)] }
}

/**
 * Validates `unchecked` for `POST /roadmaps` and prepares its generated UUIDv7 id and
 * wire body once any pre-send cancellation check has passed.
 */
function prepareCreateRoadmap(
  unchecked: NewRoadmapInput,
  signal: AbortSignal | undefined,
): CreateRoadmapRequest {
  const { input, problems } = checkNewRoadmapInput(unchecked)
  if (Object.keys(problems).length > 0) {
    throw new AppError("unknown", {
      message: "A new roadmap's input was not checked",
    })
  }
  signal?.throwIfAborted()

  return {
    id: createUuid7(),
    shortName: input.shortName,
    title: { en: input.title, cy: null },
    familyId: input.familyId,
    categoryId: input.categoryId,
    productLead: input.productLead === "" ? null : input.productLead,
  }
}

export interface RoadmapsResource {
  listRoadmaps(options?: RepositoryReadOptions): Promise<Roadmap[]>
  resolveUuid(
    roadmapId: string,
    options?: RepositoryReadOptions,
  ): Promise<string>
  addRoadmap(
    unchecked: NewRoadmapInput,
    options?: RepositoryReadOptions,
  ): Promise<NewRoadmapOutcome>
  matchRoadmapToLists(
    loaded: Roadmap,
    options?: RepositoryReadOptions,
  ): Promise<MatchOutcome>
}

/**
 * Tenant-scoped roadmap collection reads, creation, list-matching and slug-to-UUID cache
 * behind `ApiRoadmapRepository` (STY-116, STY-128, STY-129, STY-138).
 */
export function createRoadmapsResource({
  http,
  tenantPath,
}: TenantApiContext): RoadmapsResource {
  /**
   * Each roadmap's UUID by its slug: the roadmaps this tenant listed last, and any added
   * since. A slug is never changed or used again (ADR-015), so one found stays right
   * until a list no longer holds it.
   */
  const roadmapUuids = new Map<string, string>()

  /** Maps `response` (including `draftStatus`) and remembers its UUID for item reads. */
  function rememberRoadmap(response: RoadmapResponse): Roadmap {
    const mapped = toRoadmap(response)
    roadmapUuids.set(mapped.id, mapped.itemsLocation)
    return mapped
  }

  async function listRoadmaps({ signal }: RepositoryReadOptions = {}): Promise<
    Roadmap[]
  > {
    const { roadmaps } = await http.get(
      `${tenantPath}/roadmaps`,
      zRoadmapsResponse,
      { signal },
    )
    // The list is the tenant's roadmaps not retired: one it no longer holds is not found.
    roadmapUuids.clear()
    return roadmaps.map(rememberRoadmap)
  }

  /** The UUID of the roadmap with the slug `roadmapId`, read once if not yet found. */
  async function resolveUuid(
    roadmapId: string,
    options: RepositoryReadOptions = {},
  ): Promise<string> {
    const found = roadmapUuids.get(roadmapId)
    if (found !== undefined) return found
    const listed = (await listRoadmaps(options)).find(
      ({ id }) => id === roadmapId,
    )
    if (!listed) {
      throw new AppError("not-found", {
        message: "The tenant lists no roadmap with this id",
      })
    }
    return listed.itemsLocation
  }

  /**
   * Reads the roadmaps once after a create whose answer was lost: `id` listed is the
   * roadmap added; else its short name in use is another's; else `lost` is rethrown. A
   * failed read is unconfirmed.
   */
  async function settleLostRoadmap(
    id: string,
    shortName: string,
    lost: AppError,
  ): Promise<NewRoadmapOutcome> {
    let roadmaps: Roadmap[]
    try {
      roadmaps = await listRoadmaps()
    } catch {
      return { status: "unconfirmed" }
    }
    const written = roadmaps.find(({ itemsLocation }) => itemsLocation === id)
    // The API keeps no name but a roadmap's: its address is all that is in use.
    const settled = settleLostNewRoadmap(written ?? null, shortName, {
      roadmaps,
      names: [],
    })
    if (settled === null) throw lost
    return settled
  }

  async function addRoadmap(
    unchecked: NewRoadmapInput,
    { signal }: RepositoryReadOptions = {},
  ): Promise<NewRoadmapOutcome> {
    const body = prepareCreateRoadmap(unchecked, signal)
    try {
      const created = await http.post(
        `${tenantPath}/roadmaps`,
        zRoadmapResponse,
        { body, idempotencyKey: crypto.randomUUID() },
      )
      const roadmap = rememberRoadmap(created)
      return { status: "added", roadmap }
    } catch (error) {
      if (isAppError(error) && error.kind === "network") {
        return settleLostRoadmap(body.id, body.shortName, error)
      }
      const refused = refusedNewRoadmap(error)
      if (refused) return refused
      throw error
    }
  }

  async function matchRoadmapToLists(
    loaded: Roadmap,
    { signal }: RepositoryReadOptions = {},
  ): Promise<MatchOutcome> {
    const current = (await listRoadmaps({ signal })).find(
      ({ id }) => id === loaded.id,
    )
    const plan = planListMatch(loaded, current)
    // Unreachable: `toRoadmap` never makes a roadmap out of step, so nothing is written.
    if (plan.kind === "write") {
      throw new AppError("unknown", {
        message: "Roadmaps API listed a roadmap out of step with its lists",
      })
    }
    return plan.outcome
  }

  return {
    listRoadmaps,
    resolveUuid,
    addRoadmap,
    matchRoadmapToLists,
  }
}
