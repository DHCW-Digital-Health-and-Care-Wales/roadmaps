import { PlusIcon } from "lucide-react"
import { use, useId, useRef, useState, type Ref } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { useSessionAction } from "@/features/auth/session-action"
import { useAuth } from "@/features/auth/use-auth"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"

import { AssignedRoadmaps } from "../components/assigned-roadmaps"
import { RefreshButton } from "../components/refresh-button"
import { RoadmapGroups } from "../components/roadmap-groups"
import { RoadmapGridSkeleton } from "../components/roadmap-grid-skeleton"
import { RoadmapsEmptyState } from "../components/roadmaps-empty-state"
import { RoadmapsErrorState } from "../components/roadmaps-error-state"
import { SegmentedSwitch } from "../components/segmented-switch"
import { RoadmapDialog } from "../dialogs/roadmap-dialog"
import { useOpenAddedRoadmap } from "../hooks/use-added-roadmap"
import { useRoadmapChangeCues } from "../hooks/use-roadmap-change-cues"
import { useRoadmapsWithLeads } from "../hooks/use-roadmaps-with-leads"
import {
  type RoadmapListView,
  useRoadmapListView,
} from "../list-view/roadmap-list-view-context"
import { RoadmapScopeContext } from "../roadmap-scope"

const TITLE_ID = "roadmaps-title"

/**
 * The home page once there is (or was) a session: the roadmaps with loading, empty,
 * error and expired states under a title and the count, with "Add a roadmap" (once the
 * list has loaded; it opens the roadmap dialog and then the roadmap it added, STY-041)
 * and Refresh on one row (STY-058), at the end of the title's row from 640px (STY-196
 * S1, S8). In API mode the title is "Roadmaps", as the list is the organisation's, and
 * to a Product Lead a switch under it chooses between every roadmap, those they may edit
 * tagged, and only those (`AssignedRoadmaps`), the choice kept between pages
 * (`useRoadmapListView`). While expired, roadmaps loaded earlier
 * stay visible under a Reconnect prompt and nothing refetches until the user reconnects;
 * Refresh and "Add a roadmap" ask to reconnect first, then carry on (STY-057). In API
 * mode, "Add a roadmap" is offered only to a member whose role may create roadmaps
 * (STY-129 S4); the API refuses anyone else's write. In API mode each card names its
 * assigned leads, read beside the roadmaps (`useRoadmapsWithLeads`), and Refresh reads
 * both; a failure to read the leads is an alert of its own, only where roadmaps are
 * listed and the roadmaps have none (STY-170 S2, S4).
 */
export function RoadmapsPage() {
  const { t } = useTranslation()
  const { mode } = useAuth()
  const list = useRoadmapsWithLeads()
  const { roadmaps, problem, leads } = list
  const changeCues = useRoadmapChangeCues(roadmaps)
  const changeCuesOf = changeCues.byId ? changeCues.of : undefined
  const listView = useRoadmapListView()
  const allButtonRef = useRef<HTMLButtonElement>(null)
  const assignedButtonId = useId()
  const mayAdd = useTenantPermission(
    use(RoadmapScopeContext),
    "roadmaps:create",
  )
  const [adding, setAdding] = useState(false)
  // The "Add a roadmap" button clicked, of the two an empty list shows: where focus
  // returns as the dialog closes (DEF-008). The one beside Refresh stands in for the
  // panel's, which a read can remove while the dialog is open.
  const clickedRef = useRef<HTMLElement | null>(null)
  const toolbarAddRef = useRef<HTMLButtonElement>(null)
  // Read when the dialog restores focus, after its closing animation: a read that lands
  // meanwhile can remove the button that was clicked.
  const opener = () =>
    clickedRef.current?.isConnected ? clickedRef.current : toolbarAddRef.current
  const openAdded = useOpenAddedRoadmap()

  const unpublished =
    roadmaps?.filter(({ published }) => !published).length ?? 0
  // Those the reader may edit, a roadmap whose access goes leaving at once (STY-170 D16).
  const assigned = roadmaps?.filter(({ canEdit }) => canEdit) ?? []
  // The choice of view needs roadmaps to choose among (STY-196 S3).
  const switchShows =
    listView.offered && roadmaps !== undefined && roadmaps.length > 0

  const add = useSessionAction(() => {
    setAdding(true)
  })
  const addButton = (ref?: Ref<HTMLButtonElement>) =>
    roadmaps &&
    mayAdd && (
      <Button
        ref={ref}
        onClick={(event) => {
          clickedRef.current = event.currentTarget
          add(event.currentTarget)
        }}
      >
        <PlusIcon data-icon="inline-start" aria-hidden="true" />
        {t("roadmaps.add.title")}
      </Button>
    )

  return (
    <section aria-labelledby={TITLE_ID}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <h1 id={TITLE_ID} className="text-heading-xl">
              {t(mode === "api" ? "roadmaps.titleApi" : "roadmaps.title")}
            </h1>
            {roadmaps && roadmaps.length > 0 && (
              <p className="text-body-xs text-muted-foreground tabular-nums">
                {unpublished > 0
                  ? t("roadmaps.countWithUnpublished", {
                      total: roadmaps.length,
                      unpublished,
                    })
                  : t("roadmaps.count", { count: roadmaps.length })}
              </p>
            )}
          </div>
          {/* Wraps before the page would scroll sideways: the Welsh is the longer. */}
          <div className="flex flex-wrap items-center gap-3 sm:shrink-0">
            {addButton(toolbarAddRef)}
            <RefreshButton
              fetching={list.refreshing}
              onRefresh={list.refresh}
            />
          </div>
        </div>
        {switchShows && (
          <SegmentedSwitch<RoadmapListView>
            label={t("roadmaps.listView.label")}
            size="sm"
            value={listView.view}
            onChoose={listView.choose}
            choices={[
              {
                value: "all",
                label: t("roadmaps.listView.all", { total: roadmaps.length }),
                ref: allButtonRef,
              },
              {
                value: "assigned",
                label: t("roadmaps.listView.assigned", {
                  total: assigned.length,
                }),
                id: assignedButtonId,
              },
            ]}
          />
        )}
      </div>

      <div className="mt-8 flex flex-col gap-4">
        {roadmaps ? (
          <>
            {problem && (
              <RoadmapsErrorState
                variant="alert"
                error={problem}
                onRetry={list.retry}
                retrying={list.fetching}
              />
            )}
            {/* Only where cards would name the leads (STY-170 S4). */}
            {leads?.problem && roadmaps.length > 0 && (
              <RoadmapsErrorState
                variant="alert"
                subject="assignments"
                error={leads.problem}
                onRetry={leads.retry}
                retrying={leads.fetching}
              />
            )}
            {roadmaps.length === 0 ? (
              <RoadmapsEmptyState action={addButton()} />
            ) : switchShows && listView.view === "assigned" ? (
              <AssignedRoadmaps
                roadmaps={assigned}
                labelledBy={assignedButtonId}
                mayAdd={mayAdd}
                onShowAll={() => {
                  listView.choose("all")
                  allButtonRef.current?.focus()
                }}
                leadsOf={leads?.of}
                changeCuesOf={changeCuesOf}
              />
            ) : (
              <RoadmapGroups
                roadmaps={roadmaps}
                tagsAssigned={switchShows}
                leadsOf={leads?.of}
                changeCuesOf={changeCuesOf}
              />
            )}
          </>
        ) : problem ? (
          <RoadmapsErrorState
            variant="panel"
            error={problem}
            onRetry={list.retry}
            retrying={list.fetching}
          />
        ) : (
          <RoadmapGridSkeleton />
        )}
      </div>
      {/* Only the buttons are gated: a form already open stays, with what was typed,
          though a session check finds the role lost roadmaps:create (STY-129 S4). */}
      {roadmaps && (
        <RoadmapDialog
          open={adding}
          opener={opener}
          roadmaps={roadmaps}
          onAdded={openAdded}
          onClose={() => {
            setAdding(false)
          }}
        />
      )}
    </section>
  )
}
