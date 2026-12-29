import { Link, type LinkOptions } from "@tanstack/react-router"
import type { MouseEvent, ReactNode, Ref } from "react"
import { useTranslation } from "react-i18next"

import { actionLinkClasses } from "@/components/layout/text-link-classes"
import { Badge } from "@/components/ui/badge"
import type {
  RoadmapSnapshotMetadata,
  snapshotKind,
} from "@/domain/roadmap/roadmap-snapshot"
import { cn } from "@/lib/utils"

import { formatSnapshotAuthor } from "../format-snapshot-author"
import {
  formatSnapshotTime,
  type SnapshotTimePrecision,
} from "../format-snapshot-time"

interface SavedVersionEntryProps {
  version: Pick<RoadmapSnapshotMetadata, "createdAt" | "author" | "note">
  precision: SnapshotTimePrecision
  kind: ReturnType<typeof snapshotKind>
  /** What sets apart a version the page behind the panel shows, such as **Viewing**. */
  mark: string | undefined
  /** Where its date leads, and what that does; `null` for the version already open. */
  link: { to: LinkOptions; suffix: string } | null
  /** Its date, to move focus to. */
  dateRef: Ref<HTMLElement>
  onSelect: (event: MouseEvent) => void
  lastPublishedDate?: string | undefined
  /** What more is said of it, under its note. */
  children?: ReactNode
}

/**
 * One saved version in a side panel's list (`STY-188` S1, `STY-282` S2): when it was saved,
 * by whom and why, tagged **Published** or **Latest draft** (`STY-250` D3) and with its
 * `mark`. Its note stays in the language it was written in.
 */
export function SavedVersionEntry({
  version: { createdAt, author, note },
  precision,
  kind,
  mark,
  link,
  dateRef,
  onSelect,
  lastPublishedDate,
  children,
}: SavedVersionEntryProps) {
  const { t } = useTranslation()
  const savedTime = (
    <time dateTime={createdAt}>
      {formatSnapshotTime(createdAt, t, precision) ?? createdAt}
    </time>
  )

  return (
    <li
      data-slot={mark === undefined ? "snapshot-row" : "snapshot-row-viewing"}
      className={cn(
        "flex flex-col gap-1.5 border-b border-border py-3",
        mark !== undefined && "-mx-2 border-l-4 border-l-input bg-muted px-3",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="flex min-w-0 flex-col gap-0.5">
          {link === null ? (
            <strong
              ref={dateRef}
              tabIndex={-1}
              aria-current="true"
              className="inline-flex min-h-8 w-fit items-center font-mono text-body-xs font-bold text-foreground tabular-nums outline-none focus-visible:focus-ring"
            >
              {savedTime}
            </strong>
          ) : (
            <Link
              ref={dateRef as Ref<HTMLAnchorElement>}
              {...link.to}
              // A comparison's address begins with a version's, which isn't the page open.
              activeOptions={{ exact: true }}
              onClick={onSelect}
              className={cn(
                actionLinkClasses,
                "w-fit font-mono text-link tabular-nums hover:text-link-hover",
              )}
            >
              {savedTime} <span className="sr-only">{link.suffix}</span>
            </Link>
          )}
          <span className="text-body-xs wrap-anywhere text-muted-foreground">
            {formatSnapshotAuthor(author, t)}
          </span>
        </div>
        {(kind !== "earlier" || mark !== undefined) && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {kind === "latestDraft" && (
              <Badge variant="info">
                {t("roadmaps.snapshots.history.markers.latestDraft")}
              </Badge>
            )}
            {kind === "published" && (
              <Badge variant="success">
                {t("roadmaps.snapshots.history.markers.published")}
              </Badge>
            )}
            {mark !== undefined && <Badge variant="neutral">{mark}</Badge>}
          </div>
        )}
      </div>

      {lastPublishedDate !== undefined && (
        <p className="text-body-xs text-muted-foreground">
          {t("roadmaps.snapshots.lastPublished", {
            date: lastPublishedDate,
          })}
        </p>
      )}

      {note?.trim() && (
        <p className="text-body-xs wrap-anywhere whitespace-pre-line text-foreground">
          {note}
        </p>
      )}
      {children}
    </li>
  )
}
