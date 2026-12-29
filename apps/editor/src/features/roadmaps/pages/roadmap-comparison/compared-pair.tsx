import { Link, useRouter } from "@tanstack/react-router"
import { Activity, useLayoutEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import { Button } from "@/components/ui/button"
import { compareVersions } from "@/domain/roadmap/compare-versions"
import { publicationState, type Roadmap } from "@/domain/roadmap/roadmap"
import { resolveSnapshotStatus } from "@/domain/roadmap/roadmap-snapshot"

import { comparedVersions } from "../../comparison/compared-versions"
import { PublishVersionButton } from "../../components/publish-version-button"
import { SegmentedSwitch } from "../../components/segmented-switch"
import { countChanges } from "../../editing/pending-changes"
import { usePendingChanges } from "../../editing/pending-changes-context"
import { PublishVersionDialog } from "../../editing/publish-version-dialog"
import { PublishVersionNotice } from "../../editing/publish-version-notice"
import { useSnapshotPublicationReview } from "../../editing/use-snapshot-publication-review"
import {
  tenantLinks,
  type ComparisonStart,
} from "../../navigation/workspace-links"
import { SnapshotPaper } from "../roadmap-snapshot/loaded-snapshot-view"
import {
  LoadedComparisonView,
  type LoadedComparisonViewProps,
  RefreshProblems,
} from "./loaded-comparison-view"

type PairProps = LoadedComparisonViewProps & { startedFrom: ComparisonStart }
type Version = PairProps["versions"][number]
type View = "changes" | "draft" | "baseline"

/** The route keys this component by both saves. Once recognised, keep their roles
 * for reading even when the live publication or the latest draft moves on. */
export function ComparedPair(props: Omit<PairProps, "comparison">) {
  const { roadmap, versions, startedFrom } = props
  const [first, second] = versions
  const comparison = compareVersions(
    { snapshot: first.snapshot, readAt: first.query.dataUpdatedAt },
    { snapshot: second.snapshot, readAt: second.query.dataUpdatedAt },
  )
  const current = roadmap.draftStatus
  const [candidateId, setCandidateId] = useState<string>()
  const candidate = versions.find(
    (v) => v.snapshot.id === current?.latestSnapshotId,
  )
  const baseline = candidate === first ? second : first
  if (
    !candidateId &&
    candidate &&
    candidate.snapshot.id !== baseline.snapshot.id &&
    publicationState(roadmap)?.kind === "draft-ahead" &&
    baseline.snapshot.id === current?.publication?.snapshotId
  ) {
    setCandidateId(candidate.snapshot.id)
  }
  if (!candidateId) {
    return (
      <LoadedComparisonView
        {...props}
        comparison={comparison}
        notice={
          startedFrom === "draft" && (
            <ReviewRecovery
              tenantSlug={props.tenantSlug}
              roadmap={roadmap}
              draftId={first.snapshot.id}
            />
          )
        }
      />
    )
  }
  const draft = first.snapshot.id === candidateId ? first : second
  return (
    <DraftReview
      {...props}
      comparison={comparison}
      draft={draft}
      baseline={draft === first ? second : first}
    />
  )
}

function DraftReview({
  draft,
  baseline,
  ...props
}: PairProps & { draft: Version; baseline: Version }) {
  const {
    tenantSlug,
    roadmap,
    roadmapQuery,
    listProblem,
    startedFrom,
    actions,
    stop,
  } = props
  const { t } = useTranslation()
  const router = useRouter()
  const [view, setView] = useState<View>("changes")
  const positionRef = useRef(0)
  const switchedRef = useRef(false)
  const selectedRef = useRef<HTMLButtonElement>(null)
  const bannerRef = useRef<HTMLDivElement>(null)
  const messageRef = useRef<HTMLDivElement>(null)
  const { snapshot } = draft
  const [draftInfo, baselineInfo] = comparedVersions(
    [draft, baseline],
    roadmapQuery,
    t,
  )
  const current = roadmap.draftStatus
  const samePair =
    current?.latestSnapshotId === snapshot.id &&
    current.publication?.snapshotId === baseline.snapshot.id
  const status = resolveSnapshotStatus(snapshot, {
    currentDraftStatus: current,
    snapshotUpdatedAt: draft.query.dataUpdatedAt,
    roadmapUpdatedAt: roadmapQuery.dataUpdatedAt,
  })
  const currentKinds =
    draftInfo.kind === "latestDraft" && baselineInfo.kind === "published"
  const verified =
    !listProblem &&
    !draft.problem &&
    !baseline.problem &&
    !draft.query.isFetching &&
    !baseline.query.isFetching &&
    publicationState(roadmap)?.kind === "draft-ahead" &&
    currentKinds
  const state = useSnapshotPublicationReview({
    roadmap,
    snapshot,
    status,
    refreshCount: draft.query.dataUpdatedAt,
    // A cancelled refetch would otherwise resolve with the previously cached pair.
    refetchRoadmap: () =>
      roadmapQuery
        .refetch({ throwOnError: true })
        .catch((error: unknown) => ({ isError: true, error })),
    review: { baselineId: baseline.snapshot.id, verified },
  })
  const changes = usePendingChanges().changes.get(roadmap.id)
  const hasPrivate = roadmap.hasScratch || countChanges(changes) > 0
  const refresh = () => {
    void roadmapQuery.refetch()
    void draft.query.refetch()
    void baseline.query.refetch()
  }
  const choose = (next: View) => {
    if (next === view) return
    if (view === "changes") positionRef.current = window.scrollY
    switchedRef.current = true
    setView(next)
  }
  useLayoutEffect(() => {
    if (!switchedRef.current) return
    window.scrollTo({
      top: view === "changes" ? positionRef.current : 0,
      behavior: "instant",
    })
    selectedRef.current?.focus({ preventScroll: true })
  }, [view])
  const controls = (
    <SegmentedSwitch<View>
      size="sm"
      label={t("roadmaps.review.view")}
      value={view}
      onChoose={choose}
      choices={[
        {
          value: "changes",
          label: t("roadmaps.review.changes"),
          ref: view === "changes" ? selectedRef : null,
        },
        {
          value: "draft",
          label: t("roadmaps.review.full"),
          ref: view === "draft" ? selectedRef : null,
        },
        {
          value: "baseline",
          label: t(
            current?.publication?.snapshotId === baseline.snapshot.id
              ? "roadmaps.snapshots.kind.published"
              : "roadmaps.review.original",
          ),
          ref: view === "baseline" ? selectedRef : null,
        },
      ]}
    />
  )
  const identical = props.comparison.lastUpdated?.kind === "same"
  const publish = state.canOpen && view !== "baseline" && (
    <PublishVersionButton
      draft
      quiet={identical}
      pending={state.pending}
      onPublish={state.ask}
    />
  )
  const notice = (
    <>
      {state.notice && (
        <PublishVersionNotice
          ref={messageRef}
          roadmapId={roadmap.id}
          savedTime={draftInfo.savedTime}
          notice={state.notice}
          onDismiss={state.dismissNotice}
        />
      )}
      {hasPrivate && <p>{t("roadmaps.review.private")}</p>}
      {!samePair && state.notice?.kind !== "published" && !state.pending && (
        <ReviewRecovery
          tenantSlug={tenantSlug}
          roadmap={roadmap}
          draftId={snapshot.id}
          baselineId={baseline.snapshot.id}
        />
      )}
      {samePair && !currentKinds && !listProblem && !state.pending && (
        <Button variant="secondary" className="w-fit" onClick={refresh}>
          {t("roadmaps.refresh")}
        </Button>
      )}
      {state.notice?.kind === "snapshot-unreadable" && (
        <Button variant="secondary" onClick={refresh}>
          {t("common.retry")}
        </Button>
      )}
    </>
  )
  const full = view === "draft" ? draft : baseline
  const links = tenantLinks(tenantSlug)
  return (
    <>
      <Activity mode={view === "changes" ? "visible" : "hidden"}>
        <LoadedComparisonView
          {...props}
          stop={startedFrom === "draft" ? null : stop}
          reviewSwitch={view === "changes" ? controls : null}
          publish={publish}
          notice={view === "changes" ? notice : null}
        />
      </Activity>
      {view !== "changes" && (
        <section className="flex flex-1 flex-col">
          <SnapshotPaper
            key={full.snapshot.id}
            tenantSlug={tenantSlug}
            roadmap={roadmap}
            snapshot={full.snapshot}
            snapshotUpdatedAt={full.query.dataUpdatedAt}
            roadmapUpdatedAt={roadmapQuery.dataUpdatedAt}
            fetching={roadmapQuery.isFetching || full.query.isFetching}
            onRefresh={refresh}
            bannerRef={bannerRef}
            reviewSwitch={controls}
            actions={
              <>
                {actions}
                {startedFrom === "savedVersion" && stop}
                {publish}
              </>
            }
            copyPath={
              router.buildLocation(links.snapshot(roadmap.id, full.snapshot.id))
                .pathname
            }
            notice={
              <>
                {notice}
                <RefreshProblems
                  versions={[
                    { ...draft, savedTime: draftInfo.savedTime },
                    { ...baseline, savedTime: baselineInfo.savedTime },
                  ]}
                  roadmapQuery={roadmapQuery}
                  listProblem={listProblem}
                />
                {identical && publish && (
                  <p>{t("roadmaps.review.identical")}</p>
                )}
              </>
            }
          >
            {publish && snapshot.items.length > 1 && (
              <div className="mt-6">{publish}</div>
            )}
          </SnapshotPaper>
        </section>
      )}
      <PublishVersionDialog
        roadmapId={roadmap.id}
        snapshot={snapshot}
        baseline={baseline.snapshot}
        state={state}
        notice={() => messageRef.current}
        returnTo={() => selectedRef.current ?? bannerRef.current}
      />
    </>
  )
}

function ReviewRecovery({
  tenantSlug,
  roadmap,
  draftId,
  baselineId,
}: {
  tenantSlug: string
  roadmap: Roadmap
  draftId: string
  baselineId?: string
}) {
  const { t } = useTranslation()
  const current = roadmap.draftStatus
  if (!current) return null
  const published = current.publication?.snapshotId
  const latest = current.latestSnapshotId
  const links = tenantLinks(tenantSlug)
  const already = published === draftId
  const newer = latest !== draftId
  const destination =
    published && published !== latest
      ? links.comparison(roadmap.id, latest, published)
      : links.snapshot(roadmap.id, latest)
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {(baselineId !== undefined || already || !published || newer) && (
        <p>
          {t(
            already
              ? "roadmaps.publishVersion.conflict.alreadyPublishedTitle"
              : !published
                ? "roadmaps.review.unpublished"
                : baselineId && published !== baselineId
                  ? "roadmaps.review.changed"
                  : "roadmaps.review.newer",
          )}
        </p>
      )}
      {(!already || newer) && (
        <Link {...destination} className={textLinkClasses}>
          {t("roadmaps.review.latest")}
        </Link>
      )}
      {newer && !already && (
        <Link
          {...links.snapshot(roadmap.id, draftId)}
          className={textLinkClasses}
        >
          {t("roadmaps.review.earlier")}
        </Link>
      )}
    </div>
  )
}
