import { SnapshotHistoryPanel } from "../components/snapshot-history-panel"
import { LoadedSnapshotView } from "./roadmap-snapshot/loaded-snapshot-view"
import {
  SnapshotConnectPrompt,
  SnapshotListErrorPanel,
  SnapshotLoadErrorPanel,
  SnapshotLoadingSkeleton,
  SnapshotNotFoundPanel,
  UnreadableSnapshotPanel,
} from "./roadmap-snapshot/snapshot-status-panels"
import { useRoadmapSnapshotPageState } from "./roadmap-snapshot/use-roadmap-snapshot-page-state"

export interface RoadmapSnapshotPageProps {
  roadmapId: string
  snapshotId: string
}

/**
 * `/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId`: shareable, read-only view
 * of one saved roadmap snapshot (`STY-229` S2, S6, S8; `STY-188` D2, D5–D6, D10–D15;
 * `STY-218` S3–S8, D2–D7; `STY-250` D1–D5). Renders every saved snapshot in
 * `FramedPaperSnapshot` with zero edit controls, zero private scratch bars, and zero
 * pending overlays; members holding `roadmap.canPublish` gain **Publish this version**
 * when the viewed snapshot is not already the active published version.
 */
export function RoadmapSnapshotPage({
  roadmapId,
  snapshotId,
}: RoadmapSnapshotPageProps) {
  const {
    tenantSlug,
    connected,
    roadmap,
    resolvedRoadmap,
    showsNotFound,
    listProblem,
    listFetching,
    roadmapUpdatedAt,
    outcome,
    loadedSnapshot,
    snapshotProblem,
    snapshotFetching,
    snapshotUpdatedAt,
    unreadableCreatedAt,
    staleAlert,
    historyPanel,
    retryRoadmapList,
    retrySnapshot,
    refreshLoaded,
    refetchRoadmap,
    reopenRefresh,
  } = useRoadmapSnapshotPageState(roadmapId, snapshotId)

  // Nothing loaded with a session yet: ask to sign in.
  if (roadmap === undefined && !connected) {
    return <SnapshotConnectPrompt />
  }

  // Outside API mode, outside a tenant, or roadmap unknown/removed: calm non-disclosing 3R1.
  if (tenantSlug === null || showsNotFound) {
    return <SnapshotNotFoundPanel backTo="home" />
  }

  // Roadmap list failed before any roadmap loaded.
  if (!resolvedRoadmap && listProblem) {
    return (
      <SnapshotListErrorPanel
        error={listProblem}
        retrying={listFetching}
        onRetry={retryRoadmapList}
      />
    )
  }

  const historyPanelElement =
    historyPanel.shown && resolvedRoadmap !== null ? (
      <SnapshotHistoryPanel
        key={`${tenantSlug}/${resolvedRoadmap.id}`}
        tenantSlug={tenantSlug}
        roadmap={resolvedRoadmap}
        roadmapTitle={loadedSnapshot?.roadmap.title ?? resolvedRoadmap.title}
        roadmapUpdatedAt={roadmapUpdatedAt}
        filter={historyPanel.filter}
        onChangeFilter={historyPanel.setFilter}
        currentSnapshot={loadedSnapshot}
        snapshotUpdatedAt={snapshotUpdatedAt}
        onSelectSnapshot={historyPanel.navigateAway}
        onClose={historyPanel.close}
        onReopenRefresh={reopenRefresh}
        finalFocus={historyPanel.finalFocus}
      />
    ) : null

  if (loadedSnapshot !== undefined && resolvedRoadmap) {
    return (
      <section className="flex flex-1 flex-col">
        <LoadedSnapshotView
          key={`${tenantSlug}/${resolvedRoadmap.id}/${loadedSnapshot.id}`}
          roadmap={resolvedRoadmap}
          snapshot={loadedSnapshot}
          snapshotUpdatedAt={snapshotUpdatedAt}
          roadmapUpdatedAt={roadmapUpdatedAt}
          staleAlert={staleAlert}
          fetching={snapshotFetching || listFetching}
          onRefresh={refreshLoaded}
          refetchRoadmap={refetchRoadmap}
          onOpenHistory={historyPanel.open}
        />
        {historyPanelElement}
      </section>
    )
  }

  if (outcome?.status === "not-found") {
    return <SnapshotNotFoundPanel backTo="draft" roadmapId={roadmapId} />
  }

  if (outcome?.status === "unreadable") {
    return (
      <UnreadableSnapshotPanel
        roadmapId={roadmapId}
        snapshotId={snapshotId}
        hasRoadmap={resolvedRoadmap !== null}
        draftStatus={resolvedRoadmap?.draftStatus}
        knownCreatedAt={unreadableCreatedAt}
        onOpenHistory={historyPanel.open}
        historyPanel={historyPanelElement}
      />
    )
  }

  // 3L5: network/server failure on the snapshot read — retry only the failed snapshot read.
  if (snapshotProblem) {
    return (
      <SnapshotLoadErrorPanel
        roadmapId={roadmapId}
        hasRoadmap={resolvedRoadmap !== null}
        error={snapshotProblem}
        retrying={snapshotFetching}
        onRetry={retrySnapshot}
        onOpenHistory={historyPanel.open}
        historyPanel={historyPanelElement}
      />
    )
  }

  // 3L1: accessible loading state while roadmap or snapshot detail is in flight.
  return <SnapshotLoadingSkeleton />
}
