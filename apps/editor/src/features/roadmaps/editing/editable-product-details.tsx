import { useRef } from "react"
import { useTranslation } from "react-i18next"

import type { Roadmap } from "@/domain/roadmap/roadmap"

import { ProductDetails } from "../components/product-details"
import { HistoryButton } from "../history/history-button"
import type { OpenHistory } from "../history/use-history-panel"
import { EditControls } from "./edit-controls"
import { useEditingHold } from "./editing-hold-context"
import { changedRoadmapFields, undoRoadmap } from "./pending-changes"
import {
  usePendingChangesStore,
  useRoadmapChanges,
} from "./pending-changes-context"
import { PRODUCT_DETAILS_TRIGGER_ID } from "./return-controls"

export interface EditableProductDetailsProps {
  /** The roadmap as last read. */
  roadmap: Roadmap
  /** The roadmap as shown, its pending edits applied. */
  shown: Roadmap
  /** Edit was pressed: opens the roadmap dialog, with Edit, where focus returns. */
  onEdit: (from: HTMLElement | null) => void
  /** Opens the details' history (STY-316 S9); none in Google Sheets mode. */
  onOpenHistory: OpenHistory | undefined
}

/**
 * A roadmap's facts and its product details (`ProductDetails`), with its pending
 * English shown and tagged. Open, the details end in the Changed tag and "Undo
 * changes", while a change is pending, and an Edit that opens the roadmap dialog on
 * them (STY-043, STY-065 S3): the roadmap's title, status, product lead, vision and
 * service description (STY-025 S5), its family and category (STY-028), and when it was
 * last updated (STY-036). The details stay as they are behind the dialog. To a member
 * who may not change the roadmap they have no Edit, still there to read (STY-139 S2). In API
 * mode they end in **History** for everyone (STY-316 S9).
 */
export function EditableProductDetails({
  roadmap,
  shown,
  onEdit,
  onOpenHistory,
}: EditableProductDetailsProps) {
  const { t } = useTranslation()
  const store = usePendingChangesStore()
  const changes = useRoadmapChanges(roadmap.id)
  const { held } = useEditingHold()
  const editButtonRef = useRef<HTMLButtonElement>(null)
  const changed = changedRoadmapFields(changes).length > 0
  const history = (size: "default" | "sm") =>
    onOpenHistory && (
      <HistoryButton
        subject={{ kind: "product" }}
        onOpen={onOpenHistory}
        size={size}
      />
    )

  return (
    <ProductDetails
      roadmap={shown}
      changed={changed}
      triggerId={PRODUCT_DETAILS_TRIGGER_ID}
      actions={
        roadmap.canEdit ? (
          <EditControls
            subject={t("roadmaps.productDetails.title")}
            size="default"
            align="start"
            pending={changed ? "changed" : undefined}
            editable={!held}
            editButton={editButtonRef}
            history={history("default")}
            onEdit={() => {
              onEdit(editButtonRef.current)
            }}
            onDrop={() => {
              store.update(roadmap.id, undoRoadmap)
              // "Undo changes" goes with the changes.
              editButtonRef.current?.focus()
            }}
          />
        ) : (
          onOpenHistory && (
            // Out by the button's padding, so its icon lines up with the text above it.
            <div className="-ml-2.5">{history("sm")}</div>
          )
        )
      }
    />
  )
}
