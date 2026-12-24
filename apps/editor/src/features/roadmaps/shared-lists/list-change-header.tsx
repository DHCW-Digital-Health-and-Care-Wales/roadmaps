import type { Ref } from "react"
import { Trans } from "react-i18next"

import { DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { LocalisedText } from "@/domain/roadmap/localised-text"

import { ContentText } from "../components/content-text"

export interface ListChangeHeaderProps {
  titleId: string
  /** Takes focus as a new step is shown (`useChangeSteps`). */
  titleRef: Ref<HTMLHeadingElement>
  /** The entry's name before the change. */
  name: LocalisedText
  /** Whether the change is being confirmed. */
  confirming: boolean
}

/** The title of the side panel that changes a shared list's entry, naming the entry. */
export function ListChangeHeader({
  titleId,
  titleRef,
  name,
  confirming,
}: ListChangeHeaderProps) {
  return (
    <DialogHeader>
      <DialogTitle
        ref={titleRef}
        id={titleId}
        tabIndex={-1}
        className="wrap-anywhere"
      >
        <Trans
          i18nKey={
            confirming
              ? "roadmaps.sharedLists.confirm.title"
              : "roadmaps.sharedLists.changeTitle"
          }
          components={{ name: <ContentText value={name} /> }}
        />
      </DialogTitle>
    </DialogHeader>
  )
}
