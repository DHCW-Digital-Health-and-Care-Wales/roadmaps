import type { PublishAction } from "./pending-changes-store"

type DraftRefusalBase =
  "title" | "yours" | "theirs" | "yourOrder" | "currentOrder" | "otherKept"

/** Resolves a refusal catalogue key to its shared-draft variant when `action === "draft"`. */
export function refusedKey<K extends DraftRefusalBase>(
  base: K,
  action: PublishAction,
):
  | `roadmaps.publish.notice.refused.${K}`
  | `roadmaps.publish.notice.refused.${K}Draft` {
  return action === "draft"
    ? `roadmaps.publish.notice.refused.${base}Draft`
    : `roadmaps.publish.notice.refused.${base}`
}
