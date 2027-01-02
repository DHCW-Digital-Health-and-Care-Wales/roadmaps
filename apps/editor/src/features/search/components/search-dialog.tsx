import { SearchIcon } from "lucide-react"
import { useRef } from "react"
import { useTranslation } from "react-i18next"

import { focusMain } from "@/components/layout/main-focus"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog"

import { searchShortcut } from "../search-shortcut"
import { ListedBox, type SearchBoxProps } from "./search-box"

/**
 * Where the header has no room for the box: a button that opens it over the page with its
 * list, filling a phone's screen (STY-323 S9). Closing it keeps what was typed, and goes
 * back to the button, unless a page was opened from it.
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
          else if (leftRef.current) focusMain()
        }}
      >
        <DialogContent
          position="top"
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
            list={(rows) => rows}
          />
        </DialogContent>
      </Dialog>
    </>
  )
}
