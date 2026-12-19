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
import {
  type FocusEvent,
  type Ref,
  useId,
  useLayoutEffect,
  useRef,
} from "react"
import { useTranslation } from "react-i18next"

import type { NavigationForm } from "@/components/layout/app-shell"
import { UnpublishedDot } from "@/components/layout/unpublished-dot"
import type { NavigationCountKey } from "@/components/layout/unpublished-roadmaps-context"
import { Button } from "@/components/ui/button"
import { TooltipProvider } from "@/components/ui/tooltip"
import {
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
import {
  NavigationButton,
  NavigationChangeIcons,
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

/**
 * The shell's destinations (STY-054): all the roadmaps, each roadmap grouped by family
 * as the list groups them (D3), with its colour, the families, categories and
 * organisations, and in API mode the tenant's members (STY-113 D3). The current page is
 * marked, to sight and to a screen reader (S3). Until the roadmaps are read (not
 * connected, loading, or a list that failed), it offers the pages alone, which say why
 * there is nothing to show (S4). Folded to a rail, each shows as an icon or a roadmap's
 * initials (`NavigationLink`).
 *
 * In Google Sheets mode it keeps its existing yellow dots, tab count and filter (STY-055,
 * STY-063). In API mode it applies Pass 3 design 2C (`STY-219`): right-aligned
 * `UserRoundPen` / `FilePenLine` icons on roadmap and closed-family rows, icon-free rail
 * rows with initials, tooltips and accessible names, solid family colour bars without
 * outlines, role-scoped count wording, and spelled-out reasons below roadmap names only
 * in the narrowed changes filter. With one match the count links to its shared draft
 * even while viewing a snapshot (`STY-188` D10, `STY-219` D4); with two or more it
 * toggles the changes filter. If the focused filter button disappears, focus moves to its
 * replacement one-result link, or to All roadmaps if none (`STY-219` D6).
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
  const countButtonRef = useRef<HTMLButtonElement>(null)
  const countLinkRef = useRef<HTMLAnchorElement>(null)
  const filterFocusedRef = useRef(false)

  // Rescue focus only when the filter button held focus right before disappearing: move
  // to its replacement one-result link if one exists, else All roadmaps (STY-219 S5, D6).
  useLayoutEffect(() => {
    if (narrows) {
      filterFocusedRef.current =
        countButtonRef.current !== null &&
        document.activeElement === countButtonRef.current
      return
    }
    if (!filterFocusedRef.current) return
    filterFocusedRef.current = false
    const active = document.activeElement
    const lost =
      active === null ||
      active === document.body ||
      active.getAttribute("role") === "dialog"
    if (!lost) return
    const replacement = countLinkRef.current ?? allLinkRef.current
    replacement?.focus({ preventScroll: true })
  }, [narrows, leadsTo, rail])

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
        <UnpublishedTotal
          count={count}
          countKey={search.summary.countKey}
          isApiMode={isApiMode}
          narrows={narrows}
          leadsTo={leadsTo}
          rail={rail}
          buttonRef={(element) => {
            countButtonRef.current = element
            if (element && search.takeFocusRequest("count")) element.focus()
          }}
          linkRef={countLinkRef}
          onFilterFocus={() => {
            filterFocusedRef.current = true
          }}
          onFilterBlur={(event) => {
            if (event.currentTarget.isConnected) {
              filterFocusedRef.current = false
            }
          }}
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
              changeCues={search.changeCues}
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

type FamilyContainsKey =
  | "roadmaps.navigation.families.containsPrivate"
  | "roadmaps.navigation.families.containsDraft"
  | "roadmaps.navigation.families.containsBoth"

function familyContainsKey(cues: RoadmapChangeCues): FamilyContainsKey | null {
  if (cues.privateEdits && cues.unpublishedDraft) {
    return "roadmaps.navigation.families.containsBoth"
  }
  if (cues.privateEdits) {
    return "roadmaps.navigation.families.containsPrivate"
  }
  if (cues.unpublishedDraft) {
    return "roadmaps.navigation.families.containsDraft"
  }
  return null
}

interface RoadmapGroupLinksProps {
  group: RoadmapGroup
  /** The family's name names the list: shown in full, not in a rail. */
  named: boolean
  rail: boolean
  isApiMode: boolean
  /** The roadmaps with pending changes in Sheets mode, by id. */
  changed: ReadonlySet<string>
  /** Reconciled API-mode change cues, by roadmap id (`undefined` in Sheets mode). */
  changeCues: ReadonlyMap<string, RoadmapChangeCues> | undefined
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
  changeCues,
  showReasons,
  searchKey,
  closable,
  closed,
  onToggle,
}: RoadmapGroupLinksProps) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  const content = useContent()
  const groupName = useGroupName()
  const nameId = useId()
  const listId = useId()
  const name = groupName(group)
  // Sheets mode: a closed family keeps a yellow dot while any roadmap inside is changed.
  const unpublished =
    !isApiMode && closed && group.roadmaps.some((r) => changed.has(r.id))
  // API mode (STY-219 D3): a closed family shows right-aligned change icons for every
  // reason present across its roadmaps (possibly on different roadmaps).
  const closedCues =
    isApiMode && closed
      ? combineRoadmapChangeCues(
          group.roadmaps.map((r) => changeCues?.get(r.id) ?? NO_CHANGE_CUES),
        )
      : NO_CHANGE_CUES
  const containsKey = familyContainsKey(closedCues)
  const closedLabel = isApiMode
    ? containsKey !== null
      ? t(containsKey, { name: name.text })
      : undefined
    : unpublished
      ? t("roadmaps.navigation.changed", {
          name: name.text,
          ...AS_PLAIN_WORDS,
        })
      : undefined

  return (
    <div className="flex flex-col gap-1">
      {closable ? (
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
          {isApiMode &&
            (closed ? (
              <ChevronRightIcon data-icon="inline-start" aria-hidden="true" />
            ) : (
              <ChevronDownIcon data-icon="inline-start" aria-hidden="true" />
            ))}
          <span id={nameId} lang={name.lang} className="min-w-0 wrap-anywhere">
            {name.text}
          </span>
          {isApiMode ? (
            <NavigationChangeIcons
              cues={closedCues}
              focusGroup="button"
              inlineEnd
            />
          ) : (
            <>
              {unpublished && (
                // As an entry's dot (`dotClasses`), the button being the group in focus.
                <UnpublishedDot className="bg-focus group-focus-visible/button:bg-focus-foreground" />
              )}
              {closed ? (
                <ChevronRightIcon aria-hidden="true" className="ms-auto" />
              ) : (
                <ChevronDownIcon aria-hidden="true" className="ms-auto" />
              )}
            </>
          )}
        </Button>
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
                  unpublished: !isApiMode && changed.has(roadmap.id),
                  cues: isApiMode
                    ? (changeCues?.get(roadmap.id) ?? NO_CHANGE_CUES)
                    : undefined,
                  showReason: showReasons,
                  solidSwatch: isApiMode,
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

interface UnpublishedTotalProps {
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
  buttonRef: Ref<HTMLButtonElement>
  linkRef: Ref<HTMLAnchorElement>
  onFilterFocus: () => void
  onFilterBlur: (event: FocusEvent<HTMLButtonElement>) => void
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
 * text. What a screen reader is told of the number is the shell's
 * (`UnpublishedAnnouncement`), which this drawer may not be in.
 */
function UnpublishedTotal({
  count,
  countKey,
  isApiMode,
  narrows,
  leadsTo,
  rail,
  buttonRef,
  linkRef,
  onFilterFocus,
  onFilterBlur,
  onOpenNavigation,
}: UnpublishedTotalProps) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  const search = useNavigationSearch()
  if (count === 0) return null
  const pressed = rail ? undefined : search.onlyChanged
  const entry = {
    rail,
    name: t(countKey, { count }),
    mark: {
      count,
      narrows,
      dot: !isApiMode,
      activeBar: isApiMode && !rail && search.onlyChanged,
    },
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
          ref={buttonRef}
          pressed={pressed}
          onPress={press}
          onFocus={onFilterFocus}
          onBlur={onFilterBlur}
        />
      ) : leadsTo === undefined ? (
        <NavigationText {...entry} />
      ) : (
        <NavigationLink ref={linkRef} {...links.roadmap(leadsTo)} {...entry} />
      )}
    </ul>
  )
}
