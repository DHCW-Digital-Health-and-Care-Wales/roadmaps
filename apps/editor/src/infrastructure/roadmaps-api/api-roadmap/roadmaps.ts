import {
  zRoadmapResponse,
  zRoadmapsResponse,
  type CreateRoadmapRequest,
  type RoadmapResponse,
} from "@roadmaps/api-types"

import { planListMatch, type MatchOutcome } from "@/domain/roadmap/list-match"
import {
  checkNewRoadmapInput,
  type NewRoadmapInput,
  type NewRoadmapOutcome,
} from "@/domain/roadmap/new-roadmap"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapChoiceField } from "@/domain/roadmap/roadmap-changes"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import { AppError } from "@/lib/errors"

import type { ApiError } from "../api-error"
import { zChoiceNotListedParams } from "../save-refusals"
import { settleWrite } from "../settle-write"
import type { TenantApiContext } from "../tenant-api-context"
import { toRoadmap } from "../to-roadmap"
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
function refusedNewRoadmap(error: ApiError): NewRoadmapOutcome | null {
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

  async function addRoadmap(
    unchecked: NewRoadmapInput,
    { signal }: RepositoryReadOptions = {},
  ): Promise<NewRoadmapOutcome> {
    const { input, problems } = checkNewRoadmapInput(unchecked)
    if (Object.keys(problems).length > 0) {
      throw new AppError("unknown", {
        message: "A new roadmap's input was not checked",
      })
    }
    signal?.throwIfAborted()

    const body: CreateRoadmapRequest = {
      id: createUuid7(),
      shortName: input.shortName,
      title: { en: input.title, cy: null },
      familyId: input.familyId,
      categoryId: input.categoryId,
      productLead: input.productLead === "" ? null : input.productLead,
    }
    const settled = await settleWrite(
      (idempotencyKey) =>
        http.post(`${tenantPath}/roadmaps`, zRoadmapResponse, {
          body,
          idempotencyKey,
        }),
      refusedNewRoadmap,
    )
    switch (settled.status) {
      case "answered":
        return { status: "added", roadmap: rememberRoadmap(settled.answer) }
      case "refused":
        return settled.refusal
      case "unconfirmed":
        return { status: "unconfirmed" }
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
