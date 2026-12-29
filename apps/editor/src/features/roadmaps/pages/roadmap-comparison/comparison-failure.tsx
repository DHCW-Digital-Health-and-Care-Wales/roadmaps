import { useQueryClient } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { FileWarningIcon, MapPinOffIcon } from "lucide-react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { actionLinkClasses } from "@/components/layout/text-link-classes"
import { Button } from "@/components/ui/button"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { ReadSnapshotOutcome } from "@/domain/roadmap/roadmap-snapshots-repository"
import { useAuth } from "@/features/auth/use-auth"
import type { AppError } from "@/lib/errors"
import { cn } from "@/lib/utils"

import {
  kindBeside,
  versionAsRead,
  versionUnread,
} from "../../comparison/version-kinds"
import {
  ExpiredSessionAlert,
  RoadmapsErrorState,
} from "../../components/roadmaps-error-state"
import { JOIN_READ } from "../../hooks/roadmap-queries"
import type { GatedRoadmap } from "../../components/saved-version-gate"
import { StatusPanel } from "../../components/status-panel"
import {
  formatSnapshotTime,
  snapshotTimePrecisions,
} from "../../format-snapshot-time"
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
 * version is at fault and why, as its own page would say, a way to open the one that was
 * read, and the comparison's `actions`, to change the other version or leave (STY-278 S8).
 */
export function ComparisonFailure({
  tenantSlug,
  roadmap,
  roadmapQuery,
  listProblem,
  actions,
  versions,
}: GatedRoadmap & {
  roadmap: Roadmap
  actions: ReactNode
  versions: readonly [ReadVersion, ReadVersion]
}) {
  const { t } = useTranslation()
  const links = tenantLinks(tenantSlug)
  const names = useVersionNames(
    tenantSlug,
    roadmap,
    roadmapQuery.dataUpdatedAt,
    versions,
  )
  // An expired session, not the version, is at fault for one not read before it ended.
  const expired = listProblem?.kind === "unauthenticated"
  const settled = versions.map(
    ({ outcome }) => !(expired && outcome.status === "error"),
  )
  const faults = versions.filter(
    ({ outcome }, at) => settled[at] && outcome.status !== "loaded",
  ).length

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-heading-l">{t("roadmaps.comparison.title")}</h1>
        {faults > 0 && (
          <p className="max-w-prose">
            {t(
              faults > 1
                ? "roadmaps.comparison.failure.both"
                : "roadmaps.comparison.failure.one",
            )}
          </p>
        )}
      </div>
      {expired && (
        <ExpiredSessionAlert titleAs="h2">
          {t("roadmaps.comparison.expired")}
        </ExpiredSessionAlert>
      )}
      {versions.map(
        ({ snapshotId, outcome, query }, at) =>
          settled[at] && (
            <section
              // eslint-disable-next-line @eslint-react/no-array-index-key -- A link can name one version twice, so only the place is an identity.
              key={at}
              className="flex flex-col items-start gap-3"
            >
              <h2 className="text-heading-s">{names[at]?.heading}</h2>
              {outcome.status === "loaded" ? (
                <Link
                  {...links.snapshot(roadmap.id, snapshotId)}
                  className={cn(actionLinkClasses, "hover:text-link-hover")}
                >
                  {t("roadmaps.comparison.failure.open", {
                    date: names[at]?.savedTime ?? outcome.snapshot.createdAt,
                  })}
                </Link>
              ) : (
                <div className="w-full">
                  <VersionFault outcome={outcome} query={query} />
                </div>
              )}
            </section>
          ),
      )}
      {actions}
    </section>
  )
}

/** Why one version couldn't be read, in the words of its own page but for choosing another. */
function VersionFault({
  outcome,
  query,
}: {
  outcome: Exclude<VersionOutcome, { status: "loaded" }>
  query: ReadVersion["query"]
}) {
  const { t } = useTranslation()
  const retry = (
    <Button
      variant="secondary"
      disabled={query.isFetching}
      onClick={() => {
        void query.refetch(JOIN_READ)
      }}
    >
      {t("common.retry")}
    </Button>
  )
  switch (outcome.status) {
    case "not-found":
      return (
        <StatusPanel
          icon={<MapPinOffIcon />}
          title={t("roadmaps.snapshots.notFound.title")}
          titleAs="h3"
          action={retry}
          description={t("roadmaps.snapshots.notFound.description")}
        />
      )
    case "unreadable":
      return (
        <StatusPanel
          icon={<FileWarningIcon />}
          title={t("roadmaps.snapshots.unreadable.title")}
          titleAs="h3"
          action={retry}
          description={t("roadmaps.comparison.failure.unreadable")}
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
 * Names each version by what is known of it without reading it: whether it is the
 * published one or the latest draft, and when it was saved if a list or a page has shown
 * it, told apart from the other. Otherwise by its place in the link.
 */
function useVersionNames(
  tenantSlug: string,
  roadmap: Roadmap,
  roadmapUpdatedAt: number,
  versions: readonly [ReadVersion, ReadVersion],
): { heading: string; savedTime: string | undefined }[] {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const personId = heldApiSessionOf(useAuth().state)?.personId ?? null
  const keys = snapshotKeysFor(personId, tenantSlug)
  const known = [
    ...new Set(versions.map(({ snapshotId }) => snapshotId)),
  ].flatMap(
    (snapshotId) =>
      cachedSnapshotMetadata(queryClient, keys, roadmap.id, snapshotId) ?? [],
  )
  const metadataOf = (snapshotId: string) =>
    known.find((version) => version.id === snapshotId)
  const precisions = snapshotTimePrecisions(known)
  const knownOf = ({ snapshotId, outcome, query }: ReadVersion) =>
    outcome.status === "loaded"
      ? versionAsRead(outcome.snapshot, query.dataUpdatedAt, {
          data: roadmap,
          dataUpdatedAt: roadmapUpdatedAt,
        })
      : versionUnread(snapshotId, metadataOf(snapshotId)?.revision, roadmap)
  const [one, other] = versions
  return versions.map((version, at) => {
    const { snapshotId } = version
    const savedTime = formatSnapshotTime(
      metadataOf(snapshotId)?.createdAt,
      t,
      precisions.get(snapshotId),
    )
    const kind = kindBeside(
      knownOf(version),
      knownOf(version === one ? other : one),
    )
    const name = t(`roadmaps.snapshots.kind.${kind}`)
    if (savedTime !== undefined) {
      return {
        heading: t("roadmaps.comparison.failure.dated", {
          name,
          date: savedTime,
        }),
        savedTime,
      }
    }
    const place = at === 0 ? "first" : "second"
    return {
      heading:
        kind === "earlier"
          ? t(`roadmaps.comparison.failure.place.${place}`)
          : name,
      savedTime,
    }
  })
}
