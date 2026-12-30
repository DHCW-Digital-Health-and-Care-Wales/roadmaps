import { ArrowRightIcon, GitCompareIcon } from "lucide-react"
import { type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"

import { DisclosureTrigger } from "@/components/layout/disclosure-trigger"
import { LEFT_OUT } from "@/components/layout/left-out"
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { useMediaQuery, WIDER_THAN_A_PHONE } from "@/lib/use-media-query"
import { cn } from "@/lib/utils"

import { ContentText } from "../components/content-text"
import type { ComparedVersion } from "./compared-versions"
import { VersionKindBadge } from "./version-kind-badge"

const STAMP_CLASSES =
  "font-mono text-body-xs font-bold text-snapshot-frame tabular-nums sm:text-body"

export interface ComparisonBannerProps {
  /** The roadmap's title in the newer version. */
  title: LocalisedText
  /** A verified review has its own heading. */
  reviewing?: boolean
  from: ComparedVersion
  to: ComparedVersion
  /** Pinned to the top of the screen, where only the heading, days and `toolbar` show. */
  stuck: boolean
  /** What acts on the versions, in order: publishes the draft, changes the comparison. */
  actions: ReactNode
  /** Controls for the changes below. */
  toolbar?: ReactNode
}

/**
 * The top of a comparison's paper: which two versions it shows, the older as **From** and
 * the newer as **To**, each with when, by whom and why it was saved (STY-278 S2).
 */
export function ComparisonBanner({
  title,
  reviewing,
  from,
  to,
  stuck,
  actions,
  toolbar,
}: ComparisonBannerProps) {
  const { t } = useTranslation()
  const wide = useMediaQuery(WIDER_THAN_A_PHONE)

  return (
    <>
      {/* Clear of the folded corner, unless a review's tabs come first. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 first:pr-6 sm:first:pr-9">
        <div
          className={cn(
            "inline-flex min-w-0 items-center gap-1.5 text-snapshot-frame sm:gap-2",
            stuck && "max-sm:sr-only",
          )}
        >
          <GitCompareIcon
            aria-hidden="true"
            className="size-4 shrink-0 sm:size-6"
          />
          <h1 className="text-body font-bold sm:text-heading-m">
            {t(
              reviewing ? "roadmaps.review.title" : "roadmaps.comparison.title",
            )}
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
        className={stuck ? "sr-only" : "@container"}
        {...(stuck ? LEFT_OUT : {})}
      >
        <div className="flex flex-col gap-x-6 gap-y-2.5 @2xl:flex-row @2xl:items-start">
          {wide ? (
            <div className="flex min-w-0 flex-1 items-start gap-x-6">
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
          <VersionActions className="@2xl:shrink-0 @2xl:flex-col">
            {actions}
          </VersionActions>
        </div>
      </div>
      {toolbar}
    </>
  )
}

/** What acts on the versions, on one row however narrow: a label wraps in its button first. */
export function VersionActions({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn("flex gap-2 *:min-w-0 *:shrink", className)}>
      {children}
    </div>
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
        <VersionKindBadge kind={kind} />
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
