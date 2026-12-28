import { Link } from "@tanstack/react-router"
import { LockKeyholeIcon, MapPinOffIcon } from "lucide-react"
import { type ReactNode, use } from "react"
import { useTranslation } from "react-i18next"

import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ConnectButton } from "@/features/auth/components/connect-button"
import { useAuth } from "@/features/auth/use-auth"
import type { AppError } from "@/lib/errors"
import { cn } from "@/lib/utils"

import { RoadmapsErrorState } from "../../components/roadmaps-error-state"
import { StatusPanel } from "../../components/status-panel"
import { usePendingChanges } from "../../editing/pending-changes-context"
import { useSnapshotExitCleanup } from "../../editing/use-snapshot-return"
import { useRoadmap } from "../../hooks/use-roadmaps"
import { useRoadmapsProblem } from "../../hooks/use-roadmaps-problem"
import { useWorkspaceLinks } from "../../navigation/workspace-links"
import { RoadmapScopeContext } from "../../roadmap-scope"
import { useSnapshotsRepository } from "../../snapshots-repository-context"

/** The roadmap whose saved versions a page reads, in a tenant that has them. */
export interface GatedRoadmap {
  tenantSlug: string
  /** Its data may still be loading. */
  roadmapQuery: ReturnType<typeof useRoadmap>
  listProblem: AppError | null
}

/**
 * What a page of a roadmap's saved versions shows before it can read one: a prompt to sign
 * in, a calm non-disclosing "not available" for a roadmap the reader has no access to, or
 * the roadmap list's own failure. Otherwise its `children`, for a roadmap that is neither
 * unknown nor removed.
 */
export function SavedVersionGate({
  roadmapId,
  connectPrompt,
  children,
}: {
  roadmapId: string
  connectPrompt: string
  children: (roadmap: GatedRoadmap) => ReactNode
}) {
  const { t } = useTranslation()
  const tenantSlug = use(RoadmapScopeContext)
  const links = useWorkspaceLinks()
  const snapshotsRepository = useSnapshotsRepository(tenantSlug)
  const { state } = useAuth()
  const connected = state.status === "connected"
  const roadmapQuery = useRoadmap(roadmapId)
  const {
    data: roadmap,
    error: listError,
    isFetching: listFetching,
  } = roadmapQuery
  const listProblem = useRoadmapsProblem(listError)
  const removed = usePendingChanges().removed.has(roadmapId)
  useSnapshotExitCleanup(tenantSlug, roadmapId)

  const backToHomeAction = (
    <Link
      {...links.home}
      className={cn(buttonVariants({ variant: "secondary" }))}
    >
      {t("roadmaps.detail.back")}
    </Link>
  )

  // Nothing loaded with a session yet: ask to sign in.
  if (roadmap === undefined && !connected) {
    return (
      <section>
        <StatusPanel
          icon={<LockKeyholeIcon />}
          title={t("roadmaps.detail.title")}
          titleAs="h1"
          description={connectPrompt}
          action={<ConnectButton />}
        />
      </section>
    )
  }

  // Outside API mode, outside a tenant, or roadmap unknown/removed: calm non-disclosing 3R1.
  if (
    tenantSlug === null ||
    snapshotsRepository === null ||
    (roadmap === null && !listProblem) ||
    removed
  ) {
    return <SnapshotNotFoundPanel action={backToHomeAction} />
  }

  // Roadmap list failed before any roadmap loaded.
  if (!roadmap && listProblem) {
    return (
      <section className="flex flex-col gap-4">
        <RoadmapsErrorState
          variant="panel"
          titleAs="h1"
          error={listProblem}
          onRetry={() => {
            void roadmapQuery.refetch()
          }}
          retrying={listFetching}
        />
        <div>{backToHomeAction}</div>
      </section>
    )
  }

  return children({ tenantSlug, roadmapQuery, listProblem })
}

export function SnapshotNotFoundPanel({ action }: { action: ReactNode }) {
  const { t } = useTranslation()
  return (
    <section>
      <StatusPanel
        icon={<MapPinOffIcon />}
        title={t("roadmaps.snapshots.notFound.title")}
        titleAs="h1"
        description={t("roadmaps.snapshots.notFound.description")}
        action={action}
      />
    </section>
  )
}

/** The page while its saved versions load, `label` saying so to a screen reader. */
export function SavedVersionLoading({ label }: { label: string }) {
  return (
    <section>
      <div role="status">
        <span className="sr-only">{label}</span>
        <div aria-hidden="true" className="flex flex-col gap-4 pt-1.5">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-7 w-64 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
          <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-36 w-full" />
          </div>
        </div>
      </div>
    </section>
  )
}
