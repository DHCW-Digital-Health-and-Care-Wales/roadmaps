import {
  zLocalisedTextResponse,
  zRoadmapCategoryResponse,
  type ChangeCategoryRequest,
  type CreateCategoryRequest,
  type RoadmapCategoryResponse,
} from "@roadmaps/api-types"
import { z } from "zod/mini"

import {
  categoryConflict,
  changesCategory,
  checkCategoryName,
  type CategoryChangeOutcome,
  type CategoryEdit,
  type NewCategoryOutcome,
} from "@/domain/roadmap/category-changes"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { AppError } from "@/lib/errors"

import type { ApiError } from "./api-error"
import { settleWrite } from "./settle-write"
import type { TenantApiContext } from "./tenant-api-context"
import { toCategory } from "./to-category"
import { toLocalisedText, toLocalisedTextRequest } from "./to-localised-text"
import { createUuid7 } from "./uuid7"

/**
 * `category.conflict`'s params (STY-242): the name, a category's one field, as it is held
 * now. It is one pair, so a change to its Welsh alone is a conflict too.
 */
const zCategoryConflictParams = z.object({
  conflicts: z.tuple([
    z.object({ field: z.literal("name"), current: zLocalisedTextResponse }),
  ]),
})

/** What a refused category addition came to; `null` for a refusal it doesn't name. */
function refusedNewCategory(error: ApiError): NewCategoryOutcome | null {
  switch (error.code) {
    case "category.name_taken":
      return { status: "name-taken" }
    case "category.limit_reached":
      return { status: "limit-reached" }
    default:
      return null
  }
}

/** What a refused category change came to; `null` for a refusal it doesn't name. */
function refusedCategoryChange(
  error: ApiError,
  edit: CategoryEdit,
): CategoryChangeOutcome | null {
  switch (error.code) {
    case "category.name_taken":
      return { status: "name-taken" }
    case "request.not_found":
      return { status: "category-not-found" }
    case "category.conflict": {
      const params = zCategoryConflictParams.safeParse(error.params)
      if (!params.success) {
        throw new AppError("invalid-response", {
          message: "Roadmaps API refusal category.conflict names no name",
        })
      }
      const [{ current }] = params.data.conflicts
      return {
        status: "refused",
        conflict: categoryConflict(edit, toLocalisedText(current)),
      }
    }
    default:
      return null
  }
}

/**
 * Settles a category write `send` makes: the category as the API answers it, a refusal
 * `refusalOf` names, or `unconfirmed`.
 */
async function settleCategoryWrite<Refusal>(
  send: (idempotencyKey: string) => Promise<RoadmapCategoryResponse>,
  refusalOf: (error: ApiError) => Refusal | null,
) {
  const settled = await settleWrite(send, refusalOf)
  switch (settled.status) {
    case "answered":
      return {
        status: "saved" as const,
        category: toCategory(settled.answer),
      }
    case "refused":
      return settled.refusal
    case "unconfirmed":
      return { status: "unconfirmed" as const }
  }
}

export async function addCategory(
  { http, tenantPath }: TenantApiContext,
  unchecked: LocalisedText,
): Promise<NewCategoryOutcome> {
  const { name, problems } = checkCategoryName(unchecked, [])
  if (Object.keys(problems).length > 0) {
    throw new AppError("unknown", {
      message: "A new category's name was not checked",
    })
  }
  const body: CreateCategoryRequest = {
    id: createUuid7(),
    name: toLocalisedTextRequest(name),
  }
  return settleCategoryWrite(
    (idempotencyKey) =>
      http.post(`${tenantPath}/categories`, zRoadmapCategoryResponse, {
        body,
        idempotencyKey,
      }),
    refusedNewCategory,
  )
}

export async function changeCategory(
  { http, tenantPath }: TenantApiContext,
  { category, name: unchecked }: CategoryEdit,
): Promise<CategoryChangeOutcome> {
  const { name, problems } = checkCategoryName(unchecked, [], category)
  const edit: CategoryEdit = { category, name }
  if (Object.keys(problems).length > 0 || !changesCategory(edit)) {
    throw new AppError("unknown", {
      message: "A category's change was not checked, or changes nothing",
    })
  }
  // A language left as it was goes back as read, which the API leaves as it is stored.
  const body: ChangeCategoryRequest = {
    name: {
      base: toLocalisedTextRequest(category.name),
      value: toLocalisedTextRequest(name),
    },
  }
  return settleCategoryWrite(
    (idempotencyKey) =>
      http.patch(
        `${tenantPath}/categories/${encodeURIComponent(category.id)}`,
        zRoadmapCategoryResponse,
        { body, idempotencyKey },
      ),
    (error) => refusedCategoryChange(error, edit),
  )
}
