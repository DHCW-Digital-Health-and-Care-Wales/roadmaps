import { SearchIcon } from "lucide-react"
import { useEffect, useEffectEvent, useRef } from "react"
import { useTranslation } from "react-i18next"

import { keepFocusInMain } from "@/components/layout/main-focus"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog"
import { useMediaQuery, WIDER_THAN_A_PHONE } from "@/lib/use-media-query"
import { useVisibleHeight } from "@/lib/use-visible-height"

import { useHistoryStep } from "../search-address"
import { searchShortcut } from "../search-shortcut"
import { ListedBox, type SearchBoxProps } from "./search-box"

/**
 * Where the header has no room for the box: a button that opens it over the page with its
 * list, filling a phone's screen (STY-323 S9). Closing it keeps what was typed, and goes
 * back to the button, unless a page was opened from it or by the browser's Back.
 */
export function SearchDialog({
  onPress,
  onSearch,
  onChoose,
  open,
  onOpenChange,
  ref,
  ...box
}: SearchBoxProps & { onPress: () => void }) {
  const { t } = useTranslation()
  const buttonRef = useRef<HTMLButtonElement>(null)
  // Read as it closes, and cleared only as it opens.
  const leftRef = useRef(false)
  const visible = useVisibleHeight()
  const wider = useMediaQuery(WIDER_THAN_A_PHONE)

  // Back, pressed with it open, changes the page that it hides.
  const step = useHistoryStep()
  const stepRef = useRef(step)
  const leave = useEffectEvent(() => {
    if (!open) return
    leftRef.current = true
    onOpenChange(false)
  })
  useEffect(() => {
    if (stepRef.current === step) return
    stepRef.current = step
    leave()
  }, [step])

  return (
    <>
      <Button
        ref={buttonRef}
        variant="header"
        size="icon"
        phone="compact"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-keyshortcuts={searchShortcut().keys}
        onClick={onPress}
      >
        <SearchIcon aria-hidden="true" />
        <span className="sr-only">{t("search.title")}</span>
      </Button>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        onOpenChangeComplete={(opened) => {
          if (opened) leftRef.current = false
          else if (leftRef.current) keepFocusInMain()
        }}
      >
        <DialogContent
          position="top"
          // Above a phone's keyboard, and clear of a wider screen's edges.
          style={
            visible === null
              ? undefined
              : { maxHeight: wider ? visible - 32 : visible }
          }
          closeLabel={t("common.close")}
          showCloseButton={false}
          finalFocus={() => !leftRef.current && (buttonRef.current ?? false)}
        >
          <DialogTitle className="sr-only">{t("search.title")}</DialogTitle>
          <ListedBox
            {...box}
            ref={ref}
            inline
            open={open}
            onOpenChange={onOpenChange}
            onSearch={() => {
              leftRef.current = true
              onSearch()
            }}
            onChoose={(row) => {
              leftRef.current = true
              onChoose(row)
            }}
            className="flex min-h-0 grow flex-col"
            beside={
              <DialogClose variant="ghost" className="shrink-0">
                {t("common.close")}
              </DialogClose>
            }
          />
        </DialogContent>
      </Dialog>
    </>
  )
}
