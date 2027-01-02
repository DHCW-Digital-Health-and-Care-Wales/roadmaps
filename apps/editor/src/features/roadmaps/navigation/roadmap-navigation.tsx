import { useParams } from "@tanstack/react-router"
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  SearchIcon,
} from "lucide-react"
import { type ReactNode, type Ref, useId, useRef } from "react"
import { useTranslation } from "react-i18next"

import type { NavigationForm } from "@/components/layout/app-shell"
import { useRescueFocus } from "@/components/layout/main-focus"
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
import { rememberSearch } from "@/features/search/recent-searches"
import { useSearchOwner } from "@/features/search/use-search-owner"
import { useLanguage } from "@/i18n"
import { isPlainClick } from "@/lib/plain-click"
import { cn } from "@/lib/utils"

import { findName } from "../find-name"
import { namesFamilies, type RoadmapGroup } from "../group-roadmaps"
import { useContent } from "../hooks/use-content"
import { useGroupName } from "../hooks/use-group-name"
import { AS_PLAIN_WORDS } from "../plain-words"
import { FoundText } from "./found-text"
import { NavigationChangeIcons } from "./navigation-change-icons"
import {
  NavigationButton,
  NavigationLink,
  NavigationText,
} from "./navigation-link"
import { useNavigationFilter } from "./navigation-filter-context"
import { roadmapInitials } from "./roadmap-initials"
import { useWorkspaceLinks } from "./workspace-links"
import { WORKSPACE_PAGES } from "./workspace-pages"

const { home, families, members } = WORKSPACE_PAGES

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
 * In full, it lists only the roadmaps its filter finds, each with the part found
 * underlined, in English or Welsh (STY-317 S1, S2), or says none match (STY-061 S1–S4),
 * with API mode's search of everything for the same words (STY-320 S12), or only those
 * the count shows; the rail lists every roadmap whatever the filter or the count (D4), and
 * its count's circle opens the navigation narrowed (STY-063 S7). All roadmaps, the count
 * and the families and members pages always show.
 *
 * Listed whole, each family's name is a button that closes and opens its roadmaps, with
 * "Close all" above them (STY-062 S1, S3); narrowed by the filter or the count, a closed
 * family shows what it holds under a plain heading (S6), and the rail lists every
 * roadmap, with no family control (S7).
 *
 * In Google Sheets mode it keeps its existing yellow dots, tab count and filter (STY-055,
 * STY-063; changes are held for the tab, so the count shows while roadmaps are unread as
 * text alone). In API mode it applies Pass 3 design 2C
 * (`docs/analysis/draft-and-scratch-navigation-cues-ux-analysis.md`, `STY-219`):
 * right-aligned `UserRoundPen` / `FilePenLine` icons on roadmap and closed-family rows,
 * icon-free rail rows with initials, tooltips and accessible names, role-scoped count
 * wording, and spelled-out reasons below roadmap names only in the narrowed changes
 * filter. With one match the count links to its shared draft even while viewing a snapshot
 * (`STY-188` D10, `STY-219` D4); with two or more it toggles the changes filter, and if
 * the focused filter button disappears, focus moves to its replacement one-result link or
 * to All roadmaps (`STY-219` D6).
 */
export function RoadmapNavigation({
  form,
  onOpenNavigation,
}: RoadmapNavigationProps) {
  const { t } = useTranslation()
  const { mode } = useAuth()
  const isApiMode = mode === "api"
  const links = useWorkspaceLinks()
  const filter = useNavigationFilter()
  const searchOwner = useSearchOwner()
  const groups = filter.groups ?? []
  const rail = form === "rail"
  const named = namesFamilies(groups)
  const filtered = !rail && filter.key !== ""
  const filteringChanges = !rail && filter.onlyChanged
  const narrowed = filtered || filteringChanges
  const listed = narrowed ? filter.found : groups
  // Only the whole list in full has families to close, where there are some and they have
  // names.
  const foldable = !rail && !narrowed && named && groups.length > 0
  const changed = filter.changedIds
  const count = filter.summary.count ?? 0
  const narrows = filter.canNarrow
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

  const topGroupRef = useRef<HTMLDivElement>(null)
  const allLinkRef = useRef<HTMLAnchorElement>(null)
  const countLinkRef = useRef<HTMLAnchorElement>(null)
  // If the focused filter button disappears, move focus to its replacement one-result link
  // or to All roadmaps without disturbing unaffected focus (STY-219 S5, D6).
  useRescueFocus(topGroupRef, () => countLinkRef.current ?? allLinkRef.current)

  const destinations = (
    <>
      <div ref={topGroupRef}>
        <ul className="flex flex-col gap-1">
          <NavigationLink
            ref={allLinkRef}
            {...links.home}
            // The router marks home current only there already: this says so.
            activeOptions={{ exact: true }}
            rail={rail}
            name={t(home.nameKey)}
            mark={{ icon: <home.icon aria-hidden="true" /> }}
          />
        </ul>
        <ChangeTotal
          count={count}
          countKey={filter.summary.countKey}
          isApiMode={isApiMode}
          narrows={narrows}
          leadsTo={leadsTo}
          rail={rail}
          linkRef={countLinkRef}
          onOpenNavigation={onOpenNavigation}
        />
      </div>
      {filtered && listed.length === 0 ? (
        <div className="flex flex-col gap-1">
          <p className="px-2 text-body-xs wrap-anywhere">
            {t("roadmaps.navigation.filter.noMatch", {
              query: filter.query.trim(),
            })}
          </p>
          {/* API mode's search of everything, for the same words (STY-320 S12). */}
          {"search" in links && (
            <ul>
              <NavigationLink
                {...links.search(filter.query.trim())}
                onClick={(event) => {
                  if (searchOwner && isPlainClick(event)) {
                    rememberSearch(searchOwner, filter.query)
                  }
                }}
                rail={false}
                name={t("roadmaps.navigation.filter.searchAll", {
                  query: filter.query.trim(),
                })}
                mark={{ icon: <SearchIcon aria-hidden="true" /> }}
              />
            </ul>
          )}
        </div>
      ) : (
        <>
          {foldable && (
            <CloseAllFamilies
              allClosed={filter.allClosed}
              onPress={filter.toggleAllFamilies}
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
              changeCuesOf={filter.changeCuesOf}
              showReasons={isApiMode && filteringChanges}
              searchKey={filtered ? filter.key : ""}
              closable={foldable}
              closed={foldable && filter.closed.has(group.key)}
              onToggle={() => {
                filter.toggleFamily(group.key)
              }}
            />
          ))}
        </>
      )}
      <ul className="flex flex-col gap-1 border-t border-sidebar-border pt-3">
        <NavigationLink
          {...links.families}
          rail={rail}
          name={t(families.nameKey)}
          mark={{ icon: <families.icon aria-hidden="true" /> }}
        />
        {/* A tenant's members, beneath the families (STY-113 D3): API mode alone. */}
        {"members" in links && (
          <NavigationLink
            {...links.members}
            rail={rail}
            name={t(members.nameKey)}
            mark={{ icon: <members.icon aria-hidden="true" /> }}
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
  closedLabel: string | undefined
  start?: ReactNode
  end?: ReactNode
  onToggle: () => void
}

/** Shared button shell for folding a product family's roadmaps (`STY-062`, `STY-219`). */
function FamilyToggle({
  nameId,
  listId,
  name,
  closed,
  closedLabel,
  start,
  end,
  onToggle,
}: FamilyToggleProps) {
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
      {start}
      <span id={nameId} lang={name.lang} className="min-w-0 wrap-anywhere">
        {name.text}
      </span>
      {end}
    </Button>
  )
}

type FamilyToggleModeProps = Omit<
  FamilyToggleProps,
  "closedLabel" | "start" | "end"
>

/** API-mode family header button: leading chevron and right-aligned change icons (`STY-219` D3). */
function ApiFamilyToggle({
  closed,
  closedCues,
  name,
  ...rest
}: FamilyToggleModeProps & { closedCues: RoadmapChangeCues }) {
  const { t } = useTranslation()
  const closedKind = changeCueKind(closedCues)
  const closedLabel =
    closedKind !== null
      ? t(FAMILY_CONTAINS_KEYS[closedKind], {
          name: name.text,
          ...AS_PLAIN_WORDS,
        })
      : undefined
  const Chevron = closed ? ChevronRightIcon : ChevronDownIcon
  return (
    <FamilyToggle
      {...rest}
      name={name}
      closed={closed}
      closedLabel={closedLabel}
      start={<Chevron data-icon="inline-start" aria-hidden="true" />}
      end={
        <NavigationChangeIcons
          cues={closedCues}
          focusGroup="button"
          inlineEnd
        />
      }
    />
  )
}

/** Google Sheets family header button: dot when closed with pending edits, trailing chevron (`STY-062`). */
function SheetsFamilyToggle({
  closed,
  unpublished,
  name,
  ...rest
}: FamilyToggleModeProps & { unpublished: boolean }) {
  const { t } = useTranslation()
  const closedLabel = unpublished
    ? t("roadmaps.navigation.changed", {
        name: name.text,
        ...AS_PLAIN_WORDS,
      })
    : undefined
  const Chevron = closed ? ChevronRightIcon : ChevronDownIcon
  return (
    <FamilyToggle
      {...rest}
      name={name}
      closed={closed}
      closedLabel={closedLabel}
      end={
        <>
          {unpublished && (
            // As an entry's dot (`dotClasses`), the button being the group in focus.
            <UnpublishedDot className="bg-focus group-focus-visible/button:bg-focus-foreground" />
          )}
          <Chevron aria-hidden="true" className="ms-auto" />
        </>
      }
    />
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
  changeCuesOf: (roadmap: Pick<Roadmap, "id">) => RoadmapChangeCues
  /** Spell out change reasons below each roadmap name (API changes filter only, D3). */
  showReasons: boolean
  /** What the filter compares (`searchKey`), underlined where a name holds it. */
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
  changeCuesOf,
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
  const language = useLanguage()
  const familyFound = group.family
    ? findName(group.family, searchKey, language)
    : null
  const unpublished =
    !isApiMode && closed && group.roadmaps.some((r) => changed.has(r.id))
  const closedCues =
    isApiMode && closed
      ? combineRoadmapChangeCues(group.roadmaps.map((r) => changeCuesOf(r)))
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
          <div
            className={cn("px-2 text-body-xs wrap-anywhere", rail && "sr-only")}
          >
            {/* The list's name: read with the list, not again before it. */}
            <p
              id={nameId}
              lang={name.lang}
              aria-hidden="true"
              className="font-bold"
            >
              <FoundText
                text={name.text}
                parts={familyFound?.shown && [familyFound.shown]}
              />
            </p>
            {familyFound?.other && (
              <p lang={familyFound.other.lang}>
                <FoundText
                  text={familyFound.other.text}
                  parts={[familyFound.other.part]}
                />
              </p>
            )}
          </div>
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
                        cues: changeCuesOf(roadmap),
                        showReason: showReasons,
                      }
                    : {
                        kind: "pending",
                        unpublished: changed.has(roadmap.id),
                      },
                  found: findName(roadmap.title, searchKey, language),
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
  /** Replacement link target for focus rescue when the filter button drops to 1 match. */
  linkRef: Ref<HTMLAnchorElement>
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
 * (`ChangeCountAnnouncement`), which this drawer may not be in.
 */
function ChangeTotal({
  count,
  countKey,
  isApiMode,
  narrows,
  leadsTo,
  rail,
  linkRef,
  onOpenNavigation,
}: ChangeTotalProps) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  const filter = useNavigationFilter()
  if (count === 0) return null
  const pressed = rail ? undefined : filter.onlyChanged
  const decoration = !isApiMode
    ? ("dot" as const)
    : !rail && filter.onlyChanged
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
      filter.requestFocus("count")
      filter.showChanged()
      onOpenNavigation()
    } else if (filter.onlyChanged) {
      filter.showEveryRoadmap()
    } else {
      filter.showChanged()
    }
  }
  return (
    <ul className="mt-1 flex flex-col gap-1">
      {narrows ? (
        <NavigationButton
          {...entry}
          ref={(element) => {
            if (element && filter.takeFocusRequest("count")) element.focus()
          }}
          pressed={pressed}
          onPress={press}
        />
      ) : leadsTo === undefined ? (
        <NavigationText {...entry} />
      ) : (
        <NavigationLink ref={linkRef} {...links.roadmap(leadsTo)} {...entry} />
      )}
    </ul>
  )
}
