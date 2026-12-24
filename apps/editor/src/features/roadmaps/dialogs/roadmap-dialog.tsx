import { useId } from "react"
import { useTranslation } from "react-i18next"

import { SidePanel, type SidePanelProps } from "@/components/layout/side-panel"
import { DialogHeader, DialogTitle } from "@/components/ui/dialog"

import { useAddingRoadmap } from "../hooks/use-add-roadmap"
import { AddRoadmapForm, type AddRoadmapFormProps } from "./add-roadmap-form"
import { EditRoadmapForm, type EditRoadmapFormProps } from "./edit-roadmap-form"

/** What the dialog is given to add a roadmap, or to edit the one it is given. */
type RoadmapDialogForm =
  | Omit<AddRoadmapFormProps, "labelledBy" | "onClose">
  | Omit<EditRoadmapFormProps, "labelledBy">

export type RoadmapDialogProps = RoadmapDialogForm &
  Pick<SidePanelProps, "open" | "onClose" | "finalFocus">

/**
 * The roadmap dialog (EPC-011): the one place a roadmap is added, and where its product
 * details are edited. Given a `roadmap` it edits it, with its title, every product
 * details field and its last update, and no short name (STY-043); given none it adds
 * one (STY-041). It closes as `SidePanel` sets, except while a roadmap is being added.
 */
export function RoadmapDialog({
  open,
  onClose,
  finalFocus,
  ...form
}: RoadmapDialogProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const adding = useAddingRoadmap()
  const editing = "roadmap" in form
  return (
    <SidePanel
      open={open}
      busy={!editing && adding}
      onClose={onClose}
      finalFocus={finalFocus}
    >
      <DialogHeader>
        <DialogTitle id={titleId}>
          {t(editing ? "roadmaps.edit.roadmapHeading" : "roadmaps.add.title")}
        </DialogTitle>
      </DialogHeader>
      {editing ? (
        <EditRoadmapForm labelledBy={titleId} {...form} />
      ) : (
        <AddRoadmapForm labelledBy={titleId} onClose={onClose} {...form} />
      )}
    </SidePanel>
  )
}
