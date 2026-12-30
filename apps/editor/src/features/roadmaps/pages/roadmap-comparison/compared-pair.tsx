import { Link, useRouter } from "@tanstack/react-router"
import { Activity, useLayoutEffect, useReducer, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import { Button } from "@/components/ui/button"
import { compareVersions } from "@/domain/roadmap/compare-versions"
import { publicationState, type Roadmap } from "@/domain/roadmap/roadmap"
import { resolveSnapshotStatus } from "@/domain/roadmap/roadmap-snapshot"

import {
  CompareWith,
  type CompareWithProps,
} from "../../comparison/compare-with"
import { VersionActions } from "../../comparison/comparison-banner"
import { versionAsRead } from "../../comparison/version-kinds"
import { comparedVersions } from "../../comparison/compared-versions"
import { focusPageControl, type ReviewPage } from "../../components/review-tabs"
import { PublishVersionButton } from "../../components/publish-version-button"
import { countChanges } from "../../editing/pending-changes"
import { usePendingChanges } from "../../editing/pending-changes-context"
import { PublishVersionDialog } from "../../editing/publish-version-dialog"
import { PublishVersionNotice } from "../../editing/publish-version-notice"
import { useSnapshotPublicationReview } from "../../editing/use-snapshot-publication-review"
import { useImmediateRoadmapCheck } from "../../hooks/use-roadmaps"
import {
  tenantLinks,
  type ComparisonStart,
} from "../../navigation/workspace-links"
import { SnapshotPaper } from "../roadmap-snapshot/snapshot-paper"
import { RefreshProblems } from "./refresh-problems"
import {
  LoadedComparisonView,
  type LoadedComparisonViewProps,
} from "./loaded-comparison-view"

type PairProps = Omit<LoadedComparisonViewProps, "actions"> & {
  startedFrom: ComparisonStart
  compareWith: CompareWithProps
}
type Version = PairProps["versions"][number]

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
        actions={<CompareWith {...props.compareWith} />}
        notice={startedFrom === "draft" && <LinkedPairRecovery {...props} />}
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

/** A copied link may name a draft more recent than the tab's cached list. */
function LinkedPairRecovery({
  versions,
  roadmap,
  roadmapQuery,
  tenantSlug,
  listProblem,
}: Omit<PairProps, "comparison">) {
  const { t } = useTranslation()
  if (listProblem) return null
  const status = roadmap.draftStatus
  const disagrees = versions.some(({ snapshot, query }) => {
    const current = versionAsRead(snapshot, query.dataUpdatedAt, roadmapQuery)
    return (
      current.isLatestDraft !== (status?.latestSnapshotId === snapshot.id) ||
      current.isPublished !== (status?.publication?.snapshotId === snapshot.id)
    )
  })
  if (disagrees)
    return (
      <Button
        variant="secondary"
        className="w-fit"
        onClick={() => {
          void roadmapQuery.refetch()
        }}
      >
        {t("roadmaps.refresh")}
      </Button>
    )
  return (
    <ReviewRecovery
      tenantSlug={tenantSlug}
      roadmap={roadmap}
      draftId={versions[0].snapshot.id}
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
    compareWith,
  } = props
  const { t } = useTranslation()
  const router = useRouter()
  const [refreshCount, setRefreshCount] = useState(0)
  const [publishedHere, setPublishedHere] = useState(false)
  const [view, setView] = useState<ReviewPage>("changes")
  const positionRef = useRef(0)
  const switchedRef = useRef(false)
  const [arrivals, arrive] = useReducer((count: number) => count + 1, 0)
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
    refreshCount,
    refetchRoadmap: roadmapQuery.refetch,
    review: {
      baselineId: baseline.snapshot.id,
      verified,
      check: useImmediateRoadmapCheck(roadmapQuery.refetch),
    },
  })
  const changes = usePendingChanges().changes.get(roadmap.id)
  const hasPrivate = roadmap.hasScratch || countChanges(changes) > 0
  const refresh = () => {
    void roadmapQuery.refetch()
    void draft.query.refetch().then(({ isSuccess, data }) => {
      if (!isSuccess || data.status !== "loaded") return
      if (state.notice?.kind === "snapshot-unreadable") state.dismissNotice()
      setRefreshCount((count) => count + 1)
    })
    void baseline.query.refetch()
  }
  const choose = (next: ReviewPage) => {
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
    arrive()
  }, [view])
  // Once the page shown is drawn for the window as it is now, which can move its control.
  useLayoutEffect(() => {
    if (arrivals > 0) focusPageControl(selectedRef.current)
  }, [arrivals])
  const tabs = {
    labels: {
      changes: t("roadmaps.review.changes"),
      draft: t("roadmaps.snapshots.kind.latestDraft"),
      baseline: t(
        current?.publication?.snapshotId === baseline.snapshot.id
          ? "roadmaps.snapshots.kind.published"
          : "roadmaps.review.original",
      ),
    },
    onChoose: choose,
    controlRef: selectedRef,
  }
  const identical = props.comparison.lastUpdated?.kind === "same"
  const publish = state.canOpen && view !== "baseline" && (
    <PublishVersionButton
      draft
      quiet={identical}
      pending={state.pending}
      onPublish={state.ask}
    />
  )
  const actions = (
    <CompareWith
      {...compareWith}
      // Back to shared draft goes to the same place.
      stop={startedFrom === "draft" ? undefined : compareWith.stop}
    />
  )
  const links = tenantLinks(tenantSlug)
  const notice = (
    <>
      {state.notice && (
        <PublishVersionNotice
          reviewing
          ref={messageRef}
          roadmapId={roadmap.id}
          savedTime={draftInfo.savedTime}
          notice={state.notice}
          onDismiss={() => {
            if (state.notice?.kind === "published") setPublishedHere(true)
            state.dismissNotice()
          }}
        />
      )}
      {hasPrivate && <p>{t("roadmaps.review.private")}</p>}
      {!samePair &&
        !state.hasActiveWriteHold &&
        state.notice?.kind !== "published" &&
        !state.pending && (
          <ReviewRecovery
            tenantSlug={tenantSlug}
            roadmap={roadmap}
            draftId={snapshot.id}
            baselineId={baseline.snapshot.id}
            publishedHere={publishedHere}
          />
        )}
      {samePair && !currentKinds && !listProblem && !state.pending && (
        <Button variant="secondary" className="w-fit" onClick={refresh}>
          {t("roadmaps.refresh")}
        </Button>
      )}
      {state.unreadable && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={refresh}>
            {t("common.retry")}
          </Button>
          <Link
            {...links.snapshot(roadmap.id, baseline.snapshot.id)}
            className={textLinkClasses}
          >
            {t("roadmaps.comparison.failure.open", {
              date: baselineInfo.savedTime,
            })}
          </Link>
        </div>
      )}
    </>
  )
  const full = view === "draft" ? draft : baseline
  return (
    <>
      <Activity mode={view === "changes" ? "visible" : "hidden"}>
        <LoadedComparisonView
          {...props}
          tabs={{ ...tabs, open: "changes" }}
          actions={actions}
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
            tabs={{ ...tabs, open: view }}
            actions={
              <VersionActions>
                {publish}
                {actions}
              </VersionActions>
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
            {publish && <div className="mt-6">{publish}</div>}
          </SnapshotPaper>
        </section>
      )}
      <PublishVersionDialog
        roadmapId={roadmap.id}
        snapshot={snapshot}
        review={{
          baseline: baseline.snapshot,
          comparison: props.comparison,
        }}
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
  publishedHere = false,
}: {
  tenantSlug: string
  roadmap: Roadmap
  draftId: string
  baselineId?: string
  publishedHere?: boolean
}) {
  const { t } = useTranslation()
  const current = roadmap.draftStatus
  if (!current) return null
  const published = current.publication?.snapshotId
  const latest = current.latestSnapshotId
  const links = tenantLinks(tenantSlug)
  const already = published === draftId
  const newer = latest !== draftId
  if (already && publishedHere && !newer) return null
  const upToDate = published === latest
  const destination =
    published && published !== latest
      ? links.comparison(roadmap.id, latest, published)
      : links.snapshot(roadmap.id, latest)
  const reason = (() => {
    if (upToDate && newer) return t("roadmaps.review.newPublic")
    if (already && !publishedHere) return t("roadmaps.review.already")
    if (!published) return t("roadmaps.review.unpublished")
    if (!already && baselineId && published !== baselineId)
      return t("roadmaps.review.changed")
    return newer ? t("roadmaps.review.newer") : null
  })()
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {reason && <p>{reason}</p>}
      {(!already || newer) && (
        <Link {...destination} className={textLinkClasses}>
          {t(
            upToDate
              ? "roadmaps.draftStatus.viewPublished"
              : "roadmaps.review.latest",
          )}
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
