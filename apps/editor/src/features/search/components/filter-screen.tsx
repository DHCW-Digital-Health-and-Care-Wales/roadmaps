import { ListFilterIcon } from "lucide-react"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { SidePanel } from "@/components/layout/side-panel"
import { Button } from "@/components/ui/button"
import {
  DialogBody,
  DialogClose,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import { FilterPanel, type FilterPanelProps } from "./filter-panel"

export interface FilterScreenProps extends FilterPanelProps {
  /** How many results closing it shows; `null` while that isn't known, or none is asked for. */
  total: number | null
}

/**
 * The filters on a phone or a tablet, in a screen of their own opened by a button
 * (STY-322 S9). The results change behind it, and its foot, always in view, says how many
 * there are. The page's own live region says so aloud, as it does without this open.
 */
export function FilterScreen({ total, ...panel }: FilterScreenProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  return (
    <>
      <Button
        ref={buttonRef}
        variant="secondary"
        aria-haspopup="dialog"
        className="self-start"
        onClick={() => {
          setOpen(true)
        }}
      >
        <ListFilterIcon data-icon="inline-start" aria-hidden="true" />
        {t("search.filters.title")}
      </Button>
      <SidePanel
        open={open}
        onClose={() => {
          setOpen(false)
        }}
        initialFocus={titleRef}
        finalFocus={buttonRef}
      >
        <DialogHeader>
          <DialogTitle ref={titleRef} tabIndex={-1}>
            {t("search.filters.title")}
          </DialogTitle>
        </DialogHeader>
        <DialogBody>
          <FilterPanel {...panel} />
        </DialogBody>
        <div className="sticky -bottom-6 -mx-6 -mb-6 border-t bg-popover px-6 py-4 pinned:static pinned:m-0 pinned:shrink-0">
          <DialogClose variant="default">
            {total === null
              ? t("search.filters.showAny")
              : t("search.filters.show", { count: total })}
          </DialogClose>
        </div>
      </SidePanel>
    </>
  )
}
