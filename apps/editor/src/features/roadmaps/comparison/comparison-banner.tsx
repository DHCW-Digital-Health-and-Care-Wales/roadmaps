import { Link } from "@tanstack/react-router"
import { ArrowRightIcon, GitCompareIcon, XIcon } from "lucide-react"
import { type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"

import { DisclosureTrigger } from "@/components/layout/disclosure-trigger"
import { LEFT_OUT } from "@/components/layout/left-out"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { useMediaQuery, WIDER_THAN_A_PHONE } from "@/lib/use-media-query"
import { cn } from "@/lib/utils"

import { ContentText } from "../components/content-text"
import { useWorkspaceLinks } from "../navigation/workspace-links"
import type { ComparedVersion } from "./compared-versions"

const STAMP_CLASSES =
  "font-mono text-body-xs font-bold text-snapshot-frame tabular-nums sm:text-body"

const KIND_BADGES = {
  published: "success",
  latestDraft: "info",
  earlier: "neutral",
} as const

export interface ComparisonBannerProps {
  roadmapId: string
  /** The roadmap's title in the newer version. */
  title: LocalisedText
  from: ComparedVersion
  to: ComparedVersion
  /** Pinned to the top of the screen, where only the heading, days and `toolbar` show. */
  stuck: boolean
  /** Controls for the changes below. */
  toolbar?: ReactNode
}

/**
 * The top of a comparison's paper: which two versions it shows, the older as **From** and
 * the newer as **To**, each with when, by whom and why it was saved, and **Stop
 * comparing** (STY-278 S2, S7).
 */
export function ComparisonBanner({
  roadmapId,
  title,
  from,
  to,
  stuck,
  toolbar,
}: ComparisonBannerProps) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  const wide = useMediaQuery(WIDER_THAN_A_PHONE)

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 pr-6 sm:pr-9">
        <div className="inline-flex min-w-0 items-center gap-1.5 text-snapshot-frame sm:gap-2">
          <GitCompareIcon
            aria-hidden="true"
            className="size-4 shrink-0 sm:size-6"
          />
          <h1
            className={cn(
              "text-body font-bold sm:text-heading-m",
              stuck && "max-sm:sr-only",
            )}
          >
            {t("roadmaps.comparison.title")}
          </h1>
        </div>
        {stuck ? (
          // The versions are still named below for assistive technology.
          <span
            aria-hidden="true"
            className={cn(
              STAMP_CLASSES,
              "inline-flex flex-wrap items-center gap-x-2",
            )}
          >
            {from.savedDay}
            <ArrowRightIcon className="size-4 shrink-0" />
            {to.savedDay}
          </span>
        ) : (
          <p className="max-w-104 min-w-0 text-body-xs wrap-break-word text-muted-foreground sm:max-w-120 sm:text-body">
            <ContentText value={title} />
          </p>
        )}
      </div>

      <div
        className={cn(
          stuck
            ? "sr-only"
            : "flex flex-wrap items-start justify-between gap-x-6 gap-y-2.5",
        )}
        {...(stuck ? LEFT_OUT : {})}
      >
        {wide ? (
          <div className="flex min-w-0 flex-1 basis-xl items-start gap-x-6">
            <VersionEnd end="from" version={from}>
              <SavedByAndWhy version={from} />
            </VersionEnd>
            <ArrowRightIcon
              aria-hidden="true"
              className="mt-6 size-5 shrink-0 text-snapshot-frame"
            />
            <VersionEnd end="to" version={to}>
              <SavedByAndWhy version={to} />
            </VersionEnd>
          </div>
        ) : (
          <PhoneVersions from={from} to={to} />
        )}
        <Link
          {...links.roadmap(roadmapId)}
          className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
        >
          <XIcon data-icon="inline-start" aria-hidden="true" />
          {t("roadmaps.comparison.stop")}
        </Link>
      </div>
      {toolbar}
    </>
  )
}

/** One of the two versions: when it was saved and which it is, over `children`. */
function VersionEnd({
  end,
  version: { createdAt, savedTime, kind },
  children,
}: {
  end: "from" | "to"
  version: ComparedVersion
  children?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
      <p className="text-body-xs text-muted-foreground">
        {t(`roadmaps.comparison.${end}`)}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <time dateTime={createdAt} className={STAMP_CLASSES}>
          {savedTime}
        </time>
        <Badge variant={KIND_BADGES[kind]}>
          {t(`roadmaps.snapshots.kind.${kind}`)}
        </Badge>
      </div>
      {children}
    </div>
  )
}

function SavedByAndWhy({
  version: { author, note },
}: {
  version: ComparedVersion
}) {
  const { t } = useTranslation()
  return (
    <>
      <p className="max-w-104 text-body-xs wrap-anywhere">
        {t("roadmaps.snapshots.savedBy", { author })}
      </p>
      {note !== null && (
        <p className="max-w-104 text-body-xs wrap-anywhere whitespace-pre-line text-muted-foreground">
          {note}
        </p>
      )}
    </>
  )
}

/** On a phone, who saved the two and why open on request (S2). */
function PhoneVersions({
  from,
  to,
}: Pick<ComparisonBannerProps, "from" | "to">) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <div className="flex w-full flex-col gap-1.5">
      <div className="grid grid-cols-2 gap-3">
        <VersionEnd end="from" version={from} />
        <VersionEnd end="to" version={to} />
      </div>
      <div className="text-body-xs">
        <Collapsible open={open} onOpenChange={setOpen}>
          <DisclosureTrigger open={open}>
            {t("roadmaps.comparison.savers")}
          </DisclosureTrigger>
          <CollapsibleContent>
            <dl className="flex max-w-104 flex-col gap-2 pt-1">
              <SaverAndNote end="from" version={from} />
              <SaverAndNote end="to" version={to} />
            </dl>
          </CollapsibleContent>
        </Collapsible>
      </div>
    </div>
  )
}

function SaverAndNote({
  end,
  version: { author, note },
}: {
  end: "from" | "to"
  version: ComparedVersion
}) {
  const { t } = useTranslation()
  return (
    <div>
      <dt className="font-bold wrap-anywhere">
        {t(`roadmaps.comparison.saver.${end}`, { author })}
      </dt>
      <dd className="wrap-anywhere whitespace-pre-line text-muted-foreground">
        {note ?? t("roadmaps.comparison.noNote")}
      </dd>
    </div>
  )
}
