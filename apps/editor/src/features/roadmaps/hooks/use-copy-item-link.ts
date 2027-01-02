import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import { COPIED_SHOWN_MS, copyText } from "@/lib/copy-text"

import type { LinkRefusedDialogProps } from "../components/link-refused-dialog"
import { usePanelReturnFocus } from "./use-panel-return-focus"

/** The item whose link was the last copied, by its card's key: a new one for each copy. */
export interface CopiedLink {
  readonly key: string
}

/**
 * Copies the links of a page's items: the last copied is marked for a few seconds and said, or
 * its address shows to copy by hand where the browser refuses (STY-316 S3).
 */
export function useCopyItemLink(onAnnounce: (message: string) => void) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState<CopiedLink | null>(null)
  const [refused, setRefused] = useState({ address: "", open: false })
  const returnFocus = usePanelReturnFocus()

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => {
      setCopied(null)
    }, COPIED_SHOWN_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [copied])

  const dialog: LinkRefusedDialogProps = {
    ...refused,
    onClose: () => {
      setRefused({ ...refused, open: false })
    },
    finalFocus: returnFocus.finalFocus,
  }

  return {
    copied,
    /**
     * Copies `address`, that of the item whose card has `key`, in the press that calls it, and
     * gives back what shows how that went. Focus returns to `from` from the dialog.
     */
    copy: (key: string, address: string, from: HTMLElement) => {
      const written = copyText(address)
      return () => {
        void written.then((done) => {
          if (done) {
            setCopied({ key })
            onAnnounce(t("roadmaps.items.menu.linkCopied"))
            return
          }
          setCopied(null)
          returnFocus.openedFrom(from)
          setRefused({ address, open: true })
        })
      }
    },
    dialog,
  }
}
