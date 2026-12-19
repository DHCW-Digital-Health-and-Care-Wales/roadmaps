import { useParams } from "@tanstack/react-router"
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  GlobeIcon,
  LayoutGridIcon,
  UsersIcon,
} from "lucide-react"
import { type RefObject, useId, useLayoutEffect, useRef } from "react"
import { useTranslation } from "react-i18next"

import type { NavigationForm } from "@/components/layout/app-shell"
import type { NavigationCountKey } from "@/components/layout/navigation-change-summary"
import { UnpublishedDot } from "@/components/layout/unpublished-dot"
import { Button } from "@/components/ui/button"
import { TooltipProvider } from "@/components/ui/tooltip"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  type ChangeCueKind,
  changeCueKind,
  combineRoadmapChangeCues,
  NO_CHANGE_CUES,
  type RoadmapChangeCues,
} from "@/domain/roadmap/roadmap-change-cues"
import { useAuth } from "@/features/auth/use-auth"
import { cn } from "@/lib/utils"

import { namesFamilies, type RoadmapGroup } from "../group-roadmaps"
import { useContent } from "../hooks/use-content"
import { useGroupName } from "../hooks/use-group-name"
import { AS_PLAIN_WORDS } from "../plain-words"
import { findIn } from "./narrow-roadmaps"
import { NavigationChangeIcons } from "./navigation-change-icons"
import {
  NavigationButton,
  NavigationLink,
  NavigationText,
} from "./navigation-link"
import { useNavigationSearch } from "./navigation-search-context"
import { roadmapInitials } from "./roadmap-initials"
import { useWorkspaceLinks } from "./workspace-links"

export interface RoadmapNavigationProps {
  form: NavigationForm
  /** Opens a rail, remembered as open, for its count's circle (STY-063 S7). */
  onOpenNavigation: () => void
}

const FAMILY_CONTAINS_KEYS = {
  private: "roadmaps.navigation.families.containsPrivate",
  draft: "roadmaps.navigation.families.containsDraft",
  both: "roadmaps.navigation.families.containsBoth",
} as const satisfies Record<ChangeCueKind, string>

/**
 * The shell's destinations (STY-054): all the roadmaps, each roadmap grouped by family
 * as the list groups them (D3), with its colour, the families, categories and
 * organisations, and in API mode the tenant's members (STY-113 D3). The current page is
 * marked, to sight and to a screen reader (S3). Until the roadmaps are read (not
 * connected, loading, or a list that failed), it offers the pages alone, which say why
 * there is nothing to show (S4). Folded to a rail, each shows as an icon or a roadmap's
 * initials (`NavigationLink`).
 *
 * In full, it lists only the roadmaps its search finds, each with the part found
 * underlined, or says none match (STY-061 S1–S4), or only those the count shows; the rail
 * lists every roadmap whatever the search or the count (D4), and its count's circle opens
 * the navigation narrowed (STY-063 S7). All roadmaps, the count and the families and
 * members pages always show.
 *
 * Listed whole, each family's name is a button that closes and opens its roadmaps, with
 * "Close all" above them (STY-062 S1, S3); narrowed by the search or the count, a closed
 * family shows what it holds under a plain heading (S6), and the rail lists every
 * roadmap, with no family control (S7).
 *
 * In Google Sheets mode it keeps its existing yellow dots, tab count and filter (STY-055,
 * STY-063; changes are held for the tab, so the count shows while roadmaps are unread as
 * text alone). In API mode it applies Pass 3 design 2C
 * (`docs/analysis/draft-and-scratch-navigation-cues-ux-analysis.md`, `STY-219`):
 * right-aligned `UserRoundPen` / `FilePenLine` icons on roadmap and closed-family rows,
 * icon-free rail rows with initials, tooltips and accessible names, solid family colour
 * bars without outlines, role-scoped count wording, and spelled-out reasons below roadmap
 * names only in the narrowed changes filter. With one match the count links to its shared
 * draft even while viewing a snapshot (`STY-188` D10, `STY-219` D4); with two or more it
 * toggles the changes filter, and if the focused filter button disappears, focus moves to
 * its replacement one-result link or to All roadmaps (`STY-219` D6).
 */
export function RoadmapNavigation({
  form,
  onOpenNavigation,
}: RoadmapNavigationProps) {
  const { t } = useTranslation()
  const { mode } = useAuth()
  const isApiMode = mode === "api"
  const links = useWorkspaceLinks()
  const search = useNavigationSearch()
  const groups = search.groups ?? []
  const rail = form === "rail"
  const named = namesFamilies(groups)
  const searched = !rail && search.key !== ""
  const filteringChanges = !rail && search.onlyChanged
  const narrowed = searched || filteringChanges
  const listed = narrowed ? search.found : groups
  // Only the whole list in full has families to close, where there are some and they have
  // names.
  const foldable = !rail && !narrowed && named && groups.length > 0
  const changed = search.changedIds
  const count = search.summary.count ?? 0
  const narrows = search.groups !== null && count >= 2
  const currentId = useParams({
    strict: false,
    select: (params) => params.roadmapId,
  })
  const viewingSnapshot =
    useParams({
      strict: false,
      select: (params) => params.snapshotId,
    }) !== undefined
  // Where the count leads while one roadmap matches, and it is not already that roadmap's
  // draft page (on a snapshot of that roadmap, it still links to the shared draft, D4).
  const soleChangedId =
    count === 1
      ? groups
          .flatMap((group) => group.roadmaps)
          .find((roadmap) => changed.has(roadmap.id))?.id
      : undefined
  const leadsTo =
    !viewingSnapshot && soleChangedId === currentId ? undefined : soleChangedId

  const allLinkRef = useRef<HTMLAnchorElement>(null)

  const destinations = (
    <>
      <div>
        <ul className="flex flex-col gap-1">
          <NavigationLink
            ref={allLinkRef}
            {...links.home}
            // The router marks home current only there already: this says so.
            activeOptions={{ exact: true }}
            rail={rail}
            name={t("roadmaps.navigation.all")}
            mark={{ icon: <LayoutGridIcon aria-hidden="true" /> }}
          />
        </ul>
        <ChangeTotal
          count={count}
          countKey={search.summary.countKey}
          isApiMode={isApiMode}
          narrows={narrows}
          leadsTo={leadsTo}
          rail={rail}
          allLinkRef={allLinkRef}
          onOpenNavigation={onOpenNavigation}
        />
      </div>
      {searched && listed.length === 0 ? (
        <p className="px-2 text-body-xs wrap-anywhere">
          {t("roadmaps.navigation.search.noMatch", {
            query: search.query.trim(),
          })}
        </p>
      ) : (
        <>
          {foldable && (
            <CloseAllFamilies
              allClosed={search.allClosed}
              onPress={search.toggleAllFamilies}
            />
          )}
          {listed.map((group) => (
            <RoadmapGroupLinks
              key={group.key}
              group={group}
              named={named}
              rail={rail}
              isApiMode={isApiMode}
              changed={changed}
              cuesOf={search.cuesOf}
              showReasons={isApiMode && filteringChanges}
              searchKey={searched ? search.key : ""}
              closable={foldable}
              closed={foldable && search.closed.has(group.key)}
              onToggle={() => {
                search.toggleFamily(group.key)
              }}
            />
          ))}
        </>
      )}
      <ul className="flex flex-col gap-1 border-t border-sidebar-border pt-3">
        <NavigationLink
          {...links.families}
          rail={rail}
          name={t("roadmaps.familiesLink")}
          mark={{ icon: <GlobeIcon aria-hidden="true" /> }}
        />
        {/* A tenant's members, beneath the families (STY-113 D3): API mode alone. */}
        {"members" in links && (
          <NavigationLink
            {...links.members}
            rail={rail}
            name={t("members.link")}
            mark={{ icon: <UsersIcon aria-hidden="true" /> }}
          />
        )}
      </ul>
    </>
  )
  // In a rail, moving between tooltips shows the next at once.
  return rail ? <TooltipProvider>{destinations}</TooltipProvider> : destinations
}

interface FamilyToggleProps {
  nameId: string
  listId: string
  name: { readonly text: string; readonly lang?: ContentLanguage | undefined }
  closed: boolean
  onToggle: () => void
}

/** API-mode family header button: leading chevron and right-aligned change icons (`STY-219` D3). */
function ApiFamilyToggle({
  nameId,
  listId,
  name,
  closed,
  closedCues,
  onToggle,
}: FamilyToggleProps & { closedCues: RoadmapChangeCues }) {
  const { t } = useTranslation()
  const kind = changeCueKind(closedCues)
  const closedLabel =
    kind !== null
      ? t(FAMILY_CONTAINS_KEYS[kind], { name: name.text })
      : undefined
  return (
    <Button
      variant="navigation"
      size="sm"
      wrap
      aria-expanded={!closed}
      aria-controls={closed ? undefined : listId}
      aria-label={closedLabel}
      onClick={onToggle}
      className="w-full justify-start text-start"
    >
      {closed ? (
        <ChevronRightIcon data-icon="inline-start" aria-hidden="true" />
      ) : (
        <ChevronDownIcon data-icon="inline-start" aria-hidden="true" />
      )}
      <span id={nameId} lang={name.lang} className="min-w-0 wrap-anywhere">
        {name.text}
      </span>
      <NavigationChangeIcons cues={closedCues} focusGroup="button" inlineEnd />
    </Button>
  )
}

/** Google Sheets family header button: dot when closed with pending edits, trailing chevron (`STY-062`). */
function SheetsFamilyToggle({
  nameId,
  listId,
  name,
  closed,
  unpublished,
  onToggle,
}: FamilyToggleProps & { unpublished: boolean }) {
  const { t } = useTranslation()
  const closedLabel = unpublished
    ? t("roadmaps.navigation.changed", {
        name: name.text,
        ...AS_PLAIN_WORDS,
      })
    : undefined
  return (
    <Button
      variant="navigation"
      size="sm"
      wrap
      aria-expanded={!closed}
      aria-controls={closed ? undefined : listId}
      aria-label={closedLabel}
      onClick={onToggle}
      className="w-full justify-start text-start"
    >
      <span id={nameId} lang={name.lang} className="min-w-0 wrap-anywhere">
        {name.text}
      </span>
      {unpublished && (
        // As an entry's dot (`dotClasses`), the button being the group in focus.
        <UnpublishedDot className="bg-focus group-focus-visible/button:bg-focus-foreground" />
      )}
      {closed ? (
        <ChevronRightIcon aria-hidden="true" className="ms-auto" />
      ) : (
        <ChevronDownIcon aria-hidden="true" className="ms-auto" />
      )}
    </Button>
  )
}

interface RoadmapGroupLinksProps {
  group: RoadmapGroup
  /** The family's name names the list: shown in full, not in a rail. */
  named: boolean
  rail: boolean
  isApiMode: boolean
  /** The roadmaps with pending changes in Sheets mode, by id. */
  changed: ReadonlySet<string>
  /** Reconciled API-mode change cues lookup by roadmap. */
  cuesOf: (roadmap: Pick<Roadmap, "id">) => RoadmapChangeCues
  /** Spell out change reasons below each roadmap name (API changes filter only, D3). */
  showReasons: boolean
  /** What the search compares (`searchKey`), underlined where a title holds it. */
  searchKey: string
  /** The family's name is a button that closes its list, rather than a heading. */
  closable: boolean
  /** Its list is put away; only while `closable`. */
  closed: boolean
  onToggle: () => void
}

/**
 * One family's roadmaps, in a list named for the family: under its button while the
 * families can close, put away while it is closed, and else under a plain heading.
 */
function RoadmapGroupLinks({
  group,
  named,
  rail,
  isApiMode,
  changed,
  cuesOf,
  showReasons,
  searchKey,
  closable,
  closed,
  onToggle,
}: RoadmapGroupLinksProps) {
  const links = useWorkspaceLinks()
  const content = useContent()
  const groupName = useGroupName()
  const nameId = useId()
  const listId = useId()
  const name = groupName(group)
  const unpublished =
    !isApiMode && closed && group.roadmaps.some((r) => changed.has(r.id))
  const closedCues =
    isApiMode && closed
      ? combineRoadmapChangeCues(group.roadmaps.map((r) => cuesOf(r)))
      : NO_CHANGE_CUES

  return (
    <div className="flex flex-col gap-1">
      {closable ? (
        isApiMode ? (
          <ApiFamilyToggle
            nameId={nameId}
            listId={listId}
            name={name}
            closed={closed}
            closedCues={closedCues}
            onToggle={onToggle}
          />
        ) : (
          <SheetsFamilyToggle
            nameId={nameId}
            listId={listId}
            name={name}
            closed={closed}
            unpublished={unpublished}
            onToggle={onToggle}
          />
        )
      ) : (
        named && (
          // The list's name: read with the list, not again before it.
          <p
            id={nameId}
            lang={name.lang}
            aria-hidden="true"
            className={cn(
              "px-2 text-body-xs font-bold wrap-anywhere",
              rail && "sr-only",
            )}
          >
            {name.text}
          </p>
        )
      )}
      {!closed && (
        <ul
          id={listId}
          aria-labelledby={named ? nameId : undefined}
          className="flex flex-col gap-1"
        >
          {group.roadmaps.map((roadmap) => {
            const { text: title, lang } = content(roadmap.title)
            return (
              <NavigationLink
                key={roadmap.id}
                {...links.roadmap(roadmap.id)}
                rail={rail}
                name={title}
                nameLang={lang}
                mark={{
                  colour: roadmap.colour,
                  initials: roadmapInitials(title),
                  changes: isApiMode
                    ? {
                        kind: "cues",
                        cues: cuesOf(roadmap),
                        showReason: showReasons,
                      }
                    : {
                        kind: "pending",
                        unpublished: changed.has(roadmap.id),
                      },
                  found: findIn(title, searchKey),
                }}
              />
            )
          })}
        </ul>
      )}
    </div>
  )
}

interface CloseAllFamiliesProps {
  /** Every family is closed: the button opens them. */
  allClosed: boolean
  onPress: () => void
}

/** "Close all", at the end of its own row above the families, "Open all" once all are closed (S3). */
function CloseAllFamilies({ allClosed, onPress }: CloseAllFamiliesProps) {
  const { t } = useTranslation()
  const Icon = allClosed ? ChevronsUpDownIcon : ChevronsDownUpIcon
  return (
    <div className="-mb-2 flex justify-end">
      <Button
        variant="navigation"
        size="sm"
        aria-label={t(
          allClosed
            ? "roadmaps.navigation.families.openAllName"
            : "roadmaps.navigation.families.closeAllName",
        )}
        onClick={onPress}
      >
        <Icon aria-hidden="true" />
        {t(
          allClosed
            ? "roadmaps.navigation.families.openAll"
            : "roadmaps.navigation.families.closeAll",
        )}
      </Button>
    </div>
  )
}

interface ChangeTotalProps {
  /** How many roadmaps qualify; hidden at 0 (or while unread in API mode). */
  count: number
  /** Wording key for the count (Sheets, API editor, or API viewer). */
  countKey: NavigationCountKey
  isApiMode: boolean
  /** Whether the count acts as the toggle filter button (`groups !== null && count >= 2`). */
  narrows: boolean
  /** The one roadmap it leads to, if it is not already that roadmap's draft page. */
  leadsTo: string | undefined
  rail: boolean
  /** Fallback destination when the focused filter button disappears without a 1-result link. */
  allLinkRef: RefObject<HTMLAnchorElement | null>
  /** Opens a rail, remembered as open, as its circle is pressed (S7). */
  onOpenNavigation: () => void
}

/**
 * How many roadmaps carry changes, hidden while zero or unread (`STY-055` S3, `STY-219`
 * D4). With two or more it is a button that narrows navigation to them, pressed while it
 * does (`STY-063` S1, S2; `STY-219` D5), and in a rail pressing it opens the navigation
 * narrowed with focus on the count (`STY-063` S7, `STY-219` D5). With one it links to
 * that roadmap's draft even while viewing one of its snapshots (`STY-188` D10, `STY-219`
 * D4); on the draft itself, or while the roadmaps are unread in Sheets mode, it is plain
 * text. If the focused filter button disappears, focus moves to its replacement
 * one-result link or to All roadmaps without disturbing unaffected focus (`STY-219` D6).
 * What a screen reader is told of the number is the shell's (`ChangeCountAnnouncement`),
 * which this drawer may not be in.
 */
function ChangeTotal({
  count,
  countKey,
  isApiMode,
  narrows,
  leadsTo,
  rail,
  allLinkRef,
  onOpenNavigation,
}: ChangeTotalProps) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  const search = useNavigationSearch()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const linkRef = useRef<HTMLAnchorElement>(null)
  // Tracks whether the filter button held focus right before disappearing: `onFocus` and
  // `onBlur` (checking `isConnected` so unmount blurs do not clear it) track user moves
  // between renders, while the layout effect syncs programmatic focus (such as rail open)
  // and rescues lost focus once `narrows` turns false (`STY-219` S5, D6).
  const filterFocusedRef = useRef(false)

  useLayoutEffect(() => {
    if (narrows) {
      filterFocusedRef.current =
        buttonRef.current !== null &&
        document.activeElement === buttonRef.current
      return
    }
    if (!filterFocusedRef.current) return
    filterFocusedRef.current = false
    const active = document.activeElement
    // On desktop focus falls to `body`; inside the phone drawer (a Base UI Dialog popup),
    // removing a focused child can fall back to that enclosing `role="dialog"`. Guarding
    // with `active.contains(allLinkRef.current)` ensures an unrelated modal dialog keeps
    // focus.
    const enclosingDrawer =
      active instanceof HTMLElement &&
      active.getAttribute("role") === "dialog" &&
      allLinkRef.current !== null &&
      active.contains(allLinkRef.current)
    const lost = active === null || active === document.body || enclosingDrawer
    if (!lost) return
    const replacement = linkRef.current ?? allLinkRef.current
    replacement?.focus({ preventScroll: true })
  }, [narrows, leadsTo, rail, allLinkRef])

  if (count === 0) return null
  const pressed = rail ? undefined : search.onlyChanged
  const decoration = !isApiMode
    ? ("dot" as const)
    : !rail && search.onlyChanged
      ? ("active-bar" as const)
      : undefined
  const entry = {
    rail,
    name: t(countKey, { count }),
    mark: { count, narrows, decoration },
  }
  const press = () => {
    if (rail) {
      // The circle always opens the navigation narrowed, with focus on the count (S7).
      search.requestFocus("count")
      search.showChanged()
      onOpenNavigation()
    } else if (search.onlyChanged) {
      search.showEveryRoadmap()
    } else {
      search.showChanged()
    }
  }
  return (
    <ul className="mt-1 flex flex-col gap-1">
      {narrows ? (
        <NavigationButton
          {...entry}
          ref={(element) => {
            buttonRef.current = element
            if (element && search.takeFocusRequest("count")) element.focus()
          }}
          pressed={pressed}
          onPress={press}
          onFocus={() => {
            filterFocusedRef.current = true
          }}
          onBlur={(event) => {
            if (event.currentTarget.isConnected) {
              filterFocusedRef.current = false
            }
          }}
        />
      ) : leadsTo === undefined ? (
        <NavigationText {...entry} />
      ) : (
        <NavigationLink ref={linkRef} {...links.roadmap(leadsTo)} {...entry} />
      )}
    </ul>
  )
}
