import type { ReactNode, RefObject } from "react"

import { LEFT_OUT } from "@/components/layout/left-out"
import type { RoadmapPublicationState } from "@/domain/roadmap/roadmap"

import type { PublishedStateTrigger } from "../editing/published-state-action"
import { PublishRoadmapButton } from "../editing/published-state-dialog"
import { PublicationStatus } from "./publication-status"

interface RoadmapHeaderDetailsProps {
  readonly className: string
  readonly stuck: boolean
  readonly details: ReactNode
  readonly access: ReactNode
  readonly publication: RoadmapPublicationState | undefined
  readonly canPublish: boolean
  readonly publishedState: PublishedStateTrigger
  readonly hasPrivateEdits?: boolean | undefined
  readonly publicationActions?: ReactNode
  readonly historyAction?: ReactNode
  readonly publishLatestAction?: ReactNode
  readonly publishRoadmapButton?:
    RefObject<HTMLButtonElement | null> | undefined
}

/** Wraps up to three present trailing status actions in one wrapping row, or returns a sole action unwrapped. */
function joinSlotActions(
  first?: ReactNode,
  second?: ReactNode,
  third?: ReactNode,
): ReactNode {
  const isPresent = (action: ReactNode) =>
    action !== undefined && action !== null && action !== false
  const present = [first, second, third].filter(isPresent)
  if (present.length === 0) return undefined
  if (present.length === 1) return present[0]
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {first}
      {second}
      {third}
    </div>
  )
}

/** Trailing control(s) for `PublicationStatus` by classified publication state. */
function publicationStatusAction({
  publication,
  canPublish,
  publishedState,
  publishRoadmapButton,
  publicationActions,
  historyAction,
  publishLatestAction,
}: Pick<
  RoadmapHeaderDetailsProps,
  | "publication"
  | "canPublish"
  | "publishedState"
  | "publishRoadmapButton"
  | "publicationActions"
  | "historyAction"
  | "publishLatestAction"
>): ReactNode {
  if (publication === undefined) return undefined
  if (publication.kind === "not-published") {
    return joinSlotActions(
      historyAction,
      canPublish ? (
        <PublishRoadmapButton
          state={publishedState}
          buttonRef={publishRoadmapButton}
        />
      ) : null,
    )
  }
  return joinSlotActions(
    publicationActions,
    historyAction,
    publication.kind === "draft-ahead" ? publishLatestAction : null,
  )
}

/**
 * The details, access and Design `3A` publication status block of `RoadmapHeader`.
 * Visually hidden with `LEFT_OUT` rather than unmounted while the header is stuck, so
 * Product details keeps its open state and Shift+Tab from after it lets the header go
 * (`StickyHeader`, STY-059 D7).
 */
export function RoadmapHeaderDetails({
  className,
  stuck,
  details,
  access,
  publication,
  canPublish,
  publishedState,
  hasPrivateEdits,
  publicationActions,
  historyAction,
  publishLatestAction,
  publishRoadmapButton,
}: RoadmapHeaderDetailsProps) {
  const statusAction = publicationStatusAction({
    publication,
    canPublish,
    publishedState,
    publishRoadmapButton,
    publicationActions,
    historyAction,
    publishLatestAction,
  })
  return (
    <div
      className={className}
      // Stuck, a control here reached from after it makes the block let go and
      // show it; from before, Tab passes it by.
      {...(stuck ? LEFT_OUT : {})}
    >
      {details}
      {access}
      <PublicationStatus
        status={publication}
        hasPrivateEdits={hasPrivateEdits}
        action={statusAction}
      />
    </div>
  )
}
