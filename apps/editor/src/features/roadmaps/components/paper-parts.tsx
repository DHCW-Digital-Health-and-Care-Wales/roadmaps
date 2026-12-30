import { Link } from "@tanstack/react-router"
import { ArrowLeftIcon } from "lucide-react"
import type { ReactNode, Ref } from "react"
import { useTranslation } from "react-i18next"

import { PAGE_CONTAINER_BLEED_CLASSES } from "@/components/layout/page-container"
import { actionLinkClasses } from "@/components/layout/text-link-classes"
import { cn } from "@/lib/utils"

import { useCopySnapshotLink } from "../hooks/use-copy-snapshot-link"
import { useWorkspaceLinks } from "../navigation/workspace-links"
import {
  CopySnapshotLinkButton,
  CopySnapshotLinkStatus,
} from "./copy-snapshot-link"
import { STRIP_PART } from "./strip-room"

// What `FramedPaper` and `TwoBarPaper` are both made of.

/** The plum on either side of the paper, which a pinned part of it draws again. */
export const FRAME_SIDES_CLASSES = "bg-snapshot-frame px-2 sm:px-2.5"

/** From the paper's edge to its words. */
export const PAPER_MARGIN_CLASSES = "px-4 sm:px-7"

/** Takes what is inside those margins out to the paper's edges. */
export const PAPER_BLEED_CLASSES = "-mx-4 sm:-mx-7"

export function PaperFrame({ children }: { children: ReactNode }) {
  return (
    <div
      data-slot="framed-paper-snapshot"
      className={cn(
        PAGE_CONTAINER_BLEED_CLASSES,
        FRAME_SIDES_CLASSES,
        "flex flex-1 flex-col pb-2 sm:pb-2.5",
      )}
    >
      {children}
    </div>
  )
}

export interface PaperStripProps {
  roadmapId: string
  /** Copy link's accessible name, starting with its visible label. */
  copyLinkName: string
  copyPath?: string | undefined
  /** Words about the whole paper, beside Copy link. */
  besideCopyLink?: ReactNode
}

/** **Back to shared draft** and **Copy link**, on the plum along the paper's top edge. */
export function PaperStrip({
  roadmapId,
  copyLinkName,
  copyPath,
  besideCopyLink,
  rowRef,
  between,
  children,
}: PaperStripProps & {
  rowRef?: Ref<HTMLDivElement>
  /** Shown between the two, on one row with them. */
  between?: ReactNode
  /** Anything else it holds, out of the row. */
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  const copyLink = useCopySnapshotLink(copyPath)
  return (
    <div
      ref={rowRef}
      className={cn(
        "relative items-center gap-x-3 gap-y-1.5 px-2.5 py-2 text-snapshot-frame-foreground sm:px-5 sm:py-2.5",
        between
          ? "grid grid-cols-[1fr_auto_1fr]"
          : "flex flex-wrap justify-between",
      )}
    >
      <Link
        {...links.roadmap(roadmapId)}
        {...STRIP_PART}
        className={cn(
          actionLinkClasses,
          "justify-self-start text-snapshot-frame-foreground hover:decoration-2",
          between && "whitespace-nowrap",
        )}
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4 shrink-0" />
        {t("roadmaps.snapshots.backToDraft")}
      </Link>
      {between}
      <div {...STRIP_PART} className="flex items-center gap-4 justify-self-end">
        {besideCopyLink}
        <CopySnapshotLinkButton
          copied={copyLink.feedback?.kind === "copied"}
          name={copyLinkName}
          onCopy={copyLink.copy}
        />
      </div>
      <CopySnapshotLinkStatus
        feedback={copyLink.feedback}
        message={copyLink.message}
        className="col-span-full w-full font-bold wrap-anywhere text-snapshot-frame-foreground"
      />
      {children}
    </div>
  )
}

/** Stacked sheets above the folded paper. */
export function StackedSheets() {
  return (
    <div aria-hidden="true" className="relative mx-2.5 h-3 sm:mx-4">
      <div className="absolute top-0 right-6 left-4 h-1 bg-border sm:right-9 sm:left-7" />
      <div className="absolute top-1.5 right-4 left-0 h-1 bg-secondary" />
    </div>
  )
}

/** The dog-ear, at the top right of the `relative` paper that holds it. */
export function FoldedCorner() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 32"
      className="pointer-events-none absolute top-0 right-0 z-10 size-6 sm:size-8"
    >
      <polygon points="0,0 32,0 32,32" className="fill-snapshot-frame" />
      <polygon points="0,0 32,32 0,32" className="fill-border" />
    </svg>
  )
}

/** The version banner: arrival focus's landmark, ending at the dotted line. */
export function PaperBanner({
  bannerRef,
  label,
  className,
  children,
}: {
  bannerRef: Ref<HTMLDivElement>
  /** Its accessible name: what the paper shows. */
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div
      ref={bannerRef}
      role="region"
      aria-label={label}
      tabIndex={-1}
      className={cn(
        PAPER_MARGIN_CLASSES,
        "flex flex-col gap-2.5 border-b-2 border-dotted border-input outline-none focus-visible:focus-ring",
        className,
      )}
    >
      {children}
    </div>
  )
}

/** The rest of the paper, below the banner. */
export function PaperSheet({ children }: { children: ReactNode }) {
  return (
    <div
      className={cn(
        PAPER_MARGIN_CLASSES,
        "relative flex flex-1 flex-col bg-card pt-4 pb-8 text-card-foreground shadow-popup",
      )}
    >
      {children}
    </div>
  )
}
