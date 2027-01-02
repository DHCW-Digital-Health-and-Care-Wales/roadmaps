import { useLocation } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import { COPIED_SHOWN_MS, copyText } from "@/lib/copy-text"

import { canonicalSnapshotUrl } from "../canonical-snapshot-url"

export interface CopyLinkFeedback {
  readonly serial: number
  readonly kind: "copied" | "failed"
}

/**
 * Copies the canonical shareable URL of the current snapshot route (`ADR-004`,
 * `STY-188` D5, `STY-229` S8), reporting success or a browser-address-bar fallback
 * on clipboard failure.
 */
export function useCopySnapshotLink(copyPath?: string) {
  const { t } = useTranslation()
  const pathname = useLocation({ select: (location) => location.pathname })
  const [feedback, setFeedback] = useState<CopyLinkFeedback | null>(null)

  useEffect(() => {
    if (feedback?.kind !== "copied") return
    const timer = window.setTimeout(() => {
      setFeedback((current) =>
        current?.serial === feedback.serial ? null : current,
      )
    }, COPIED_SHOWN_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [feedback])

  const copy = () => {
    const url = canonicalSnapshotUrl(copyPath ?? pathname)
    void copyText(url).then((copied) => {
      setFeedback((prev) => ({
        serial: (prev?.serial ?? 0) + 1,
        kind: copied ? "copied" : "failed",
      }))
    })
  }

  const message =
    feedback === null
      ? ""
      : feedback.kind === "copied"
        ? t("roadmaps.snapshots.linkCopied")
        : copyPath
          ? t("roadmaps.review.copyFailed", {
              url: canonicalSnapshotUrl(copyPath),
            })
          : t("roadmaps.snapshots.linkCopyFailed")

  return { copy, feedback, message }
}
