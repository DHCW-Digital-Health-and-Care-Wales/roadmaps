import { useQueryClient } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { FileWarningIcon, MapPinOffIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { actionLinkClasses } from "@/components/layout/text-link-classes"
import { buttonVariants } from "@/components/ui/button"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { snapshotKind } from "@/domain/roadmap/roadmap-snapshot"
import type { ReadSnapshotOutcome } from "@/domain/roadmap/roadmap-snapshots-repository"
import { useAuth } from "@/features/auth/use-auth"
import type { AppError } from "@/lib/errors"
import { cn } from "@/lib/utils"

import { RoadmapsErrorState } from "../../components/roadmaps-error-state"
import { StatusPanel } from "../../components/status-panel"
import { formatSnapshotTime } from "../../format-snapshot-time"
import {
  cachedSnapshotMetadata,
  snapshotKeysFor,
} from "../../hooks/snapshot-queries"
import type { useRoadmapSnapshot } from "../../hooks/use-roadmap-snapshot"
import { tenantLinks } from "../../navigation/workspace-links"

export type VersionOutcome =
  ReadSnapshotOutcome | { readonly status: "error"; readonly error: AppError }

interface ReadVersion {
  readonly snapshotId: string
  readonly outcome: VersionOutcome
  readonly query: ReturnType<typeof useRoadmapSnapshot>
}

/**
 * In place of a comparison, when one or both of its versions couldn't be read: which
 * version is at fault and why, as its own page would say, and a way to open the one that
 * was read (STY-278 S8).
 */
export function ComparisonFailure({
  tenantSlug,
  roadmap,
  versions,
}: {
  tenantSlug: string
  roadmap: Roadmap
  versions: readonly [ReadVersion, ReadVersion]
}) {
  const { t } = useTranslation()
  const links = tenantLinks(tenantSlug)
  const nameOf = useVersionName(tenantSlug, roadmap)
  // An expired session is at fault, not either version.
  const expired = versions
    .map(({ outcome }) => (outcome.status === "error" ? outcome.error : null))
    .find((error) => error?.kind === "unauthenticated")
  const shown = expired
    ? versions.filter(({ outcome }) => outcome.status === "loaded")
    : versions
  const failed = versions.filter(({ outcome }) => outcome.status !== "loaded")

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-heading-l">{t("roadmaps.comparison.title")}</h1>
        {!expired && (
          <p className="max-w-prose">
            {t(
              failed.length > 1
                ? "roadmaps.comparison.failure.both"
                : "roadmaps.comparison.failure.one",
            )}
          </p>
        )}
      </div>
      {expired && (
        <RoadmapsErrorState
          variant="panel"
          subject="comparison"
          error={expired}
          onRetry={() => undefined}
          retrying={false}
        />
      )}
      {shown.map((version) => (
        <section
          key={version.snapshotId}
          className="flex flex-col items-start gap-3"
        >
          <h2 className="text-heading-s">
            {nameOf(version, version === versions[0] ? "first" : "second")}
          </h2>
          {version.outcome.status === "loaded" ? (
            <Link
              {...links.snapshot(roadmap.id, version.snapshotId)}
              className={cn(actionLinkClasses, "hover:text-link-hover")}
            >
              {t("roadmaps.comparison.failure.open", {
                date:
                  formatSnapshotTime(version.outcome.snapshot.createdAt, t) ??
                  version.outcome.snapshot.createdAt,
              })}
            </Link>
          ) : (
            <div className="w-full">
              <VersionFault outcome={version.outcome} query={version.query} />
            </div>
          )}
        </section>
      ))}
      <Link
        {...links.roadmap(roadmap.id)}
        className={cn(buttonVariants({ variant: "secondary" }), "w-fit")}
      >
        {t("roadmaps.snapshots.backToDraft")}
      </Link>
    </section>
  )
}

/** Why one version couldn't be read, in the words of its own page. */
function VersionFault({
  outcome,
  query,
}: {
  outcome: Exclude<VersionOutcome, { status: "loaded" }>
  query: ReadVersion["query"]
}) {
  const { t } = useTranslation()
  switch (outcome.status) {
    case "not-found":
      return (
        <StatusPanel
          icon={<MapPinOffIcon />}
          title={t("roadmaps.snapshots.notFound.title")}
          titleAs="h3"
          description={t("roadmaps.snapshots.notFound.description")}
        />
      )
    case "unreadable":
      return (
        <StatusPanel
          icon={<FileWarningIcon />}
          title={t("roadmaps.snapshots.unreadable.title")}
          titleAs="h3"
          description={t("roadmaps.snapshots.unreadable.description")}
        />
      )
    case "error":
      return (
        <RoadmapsErrorState
          variant="panel"
          titleAs="h3"
          subject="snapshot"
          error={outcome.error}
          onRetry={() => {
            void query.refetch()
          }}
          retrying={query.isFetching}
        />
      )
  }
}

/**
 * Names a version by what is known of it without reading it: whether it is the published
 * one or the latest draft, and when it was saved if a list or a page has shown it.
 * Otherwise by its place in the link.
 */
function useVersionName(tenantSlug: string, { id, draftStatus }: Roadmap) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const personId = heldApiSessionOf(useAuth().state)?.personId ?? null
  return ({ snapshotId }: ReadVersion, place: "first" | "second"): string => {
    const known = cachedSnapshotMetadata(
      queryClient,
      snapshotKeysFor(personId, tenantSlug),
      id,
      snapshotId,
    )
    const kind = snapshotKind({
      isPublished: draftStatus?.publication?.snapshotId === snapshotId,
      isLatestDraft: draftStatus?.latestSnapshotId === snapshotId,
    })
    if (kind === "earlier" && !known) {
      return t(`roadmaps.comparison.failure.place.${place}`)
    }
    const name = t(`roadmaps.snapshots.kind.${kind}`)
    const savedTime = formatSnapshotTime(known?.createdAt, t)
    return savedTime === undefined
      ? name
      : t("roadmaps.comparison.failure.dated", { name, date: savedTime })
  }
}
