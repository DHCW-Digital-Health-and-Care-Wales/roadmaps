import { createLink } from "@tanstack/react-router"
import { ListFilterIcon } from "lucide-react"
import type {
  ComponentProps,
  FocusEventHandler,
  ReactElement,
  ReactNode,
  Ref,
} from "react"
import { Trans, useTranslation } from "react-i18next"

import { UnpublishedDot } from "@/components/layout/unpublished-dot"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import {
  hasAnyChangeCue,
  type RoadmapChangeCues,
} from "@/domain/roadmap/roadmap-change-cues"
import { cn } from "@/lib/utils"

import { NAVIGATION_CHANGE_CUE_DEFINITIONS } from "../components/change-cue-definitions"
import { ShownText } from "../components/content-text"
import { RoadmapSwatch } from "../components/roadmap-swatch"
import type { FoundPart } from "./narrow-roadmaps"

/** What marks a destination beside its name, and alone in a rail. */
type NavigationMark =
  /** A page's icon, shown in both forms. */
  | { icon: ReactNode }
  /**
   * A roadmap's colour as a strip, and in a rail its initials in place of its title; in
   * Sheets mode, a dot after it while it has unpublished changes (STY-055 D1), which its
   * name then says; in API mode, Pass 3 design 2C right-aligned icons (`cues`) in full
   * navigation (none on the rail, keeping the tooltip and accessible name), solid colour
   * strips without outlines (`solidSwatch`), and spelled-out reasons below the name only
   * in the changes filter (`showReason`, STY-219 D3); in full search, the matched text
   * underlined (STY-061 S1).
   */
  | {
      colour: string | null
      initials: string
      unpublished?: boolean
      cues?: RoadmapChangeCues | undefined
      showReason?: boolean | undefined
      solidSwatch?: boolean | undefined
      found?: FoundPart | null
    }
  /**
   * A number in a circle in a rail; in full, Sheets mode leads with a dot (`dot: true`),
   * while API mode omits the dot and shows a 4 px yellow bar with a 12 px gap before the
   * text while pressed (`activeBar: true`, STY-189 D7, STY-219 2C3–2C5). `narrows` ends
   * it with a filter's icon in full.
   */
  | {
      count: number
      narrows?: boolean
      dot?: boolean
      activeBar?: boolean
    }

/** What every entry takes, a link or the text that stands where one cannot lead. */
interface NavigationEntryShape {
  /** Folded to a rail: the mark, the name in a tooltip and, beyond the initials, read only. */
  rail: boolean
  name: string
  /** The shown name's `lang`: set only for a roadmap's English title in Welsh. */
  nameLang?: ContentLanguage | undefined
  mark: NavigationMark
}

// Its classes are the navigation's own, so the anchor takes none from a caller.
interface NavigationEntryProps
  extends
    Omit<ComponentProps<"a">, "children" | "className">,
    NavigationEntryShape {}

/**
 * The entry holding the current page, or a pressed button, is DHCW's active blue. The
 * entry carries it, not the link: on the link it would sort after the focus fill and hide
 * it.
 */
const entryClasses =
  "rounded-lg has-[[aria-current=page]]:bg-sidebar-accent has-[[aria-pressed=true]]:bg-sidebar-accent"

/**
 * What a link and the text beside the links share: their size and place for the mark.
 * In a rail, icons and count circles sit centred while roadmap entries start-align so
 * every colour strip and pair of initials forms one column regardless of letter widths
 * (DEF-072). An active API-mode filter button carries a 4 px yellow bar and 12 px gap
 * before its text (`ps-4` = 16 px, `STY-189` D7).
 */
function boxClasses(rail: boolean, mark: NavigationMark): string {
  const baseClasses =
    "relative flex min-h-10 items-center gap-2 rounded-lg py-2"
  if (!rail) {
    return cn(
      baseClasses,
      "count" in mark && mark.activeBar ? "ps-4 pe-2" : "px-2",
    )
  }
  return cn(
    baseClasses,
    "colour" in mark ? "ps-1.5 pe-1" : "justify-center px-1",
  )
}

/**
 * A link on navy: white, DHCW's active blue on hover, yellow when focused, and bold for
 * the current page (and an active API-mode filter). Its marks turn dark while the entry
 * is yellow (`EntryDot`, `NavigationChangeIcons`).
 */
function linkClasses(rail: boolean, mark: NavigationMark): string {
  return cn(
    boxClasses(rail, mark),
    "group/entry outline-none hover:bg-sidebar-accent focus-visible:focus-fill aria-[current=page]:font-bold",
    "count" in mark && mark.activeBar && "aria-[pressed=true]:font-bold",
  )
}

/** DHCW's yellow on navy, dark on the link's own yellow while it is focused. */
const dotClasses = "bg-focus group-focus-visible/entry:bg-focus-foreground"

/**
 * The dot of an entry with unpublished changes in Google Sheets mode, at the end of the
 * name, and in a rail at the corner of the mark.
 */
function EntryDot({ rail }: { rail: boolean }) {
  return (
    <UnpublishedDot
      className={cn(
        dotClasses,
        rail ? "absolute top-1.5 right-1.5" : "ms-auto",
      )}
    />
  )
}

export interface NavigationChangeIconsProps {
  /** Reconciled cues for one roadmap or closed product family. */
  cues: RoadmapChangeCues
  /** Parent focus group: `"entry"` on navigation links, `"button"` on closed family buttons. */
  focusGroup: "entry" | "button"
  /** Marks trailing icons for `Button size="sm"`'s `has-data-[icon=inline-end]:pr-2` alignment. */
  inlineEnd?: boolean | undefined
}

/**
 * Right-aligned API-mode change icons (Pass 3 Design 2C, `STY-189` D6, `STY-219`): a
 * lone `UserRoundPen` aligns vertically with a lone `FilePenLine`; when both appear,
 * `UserRoundPen` sits immediately to the left of `FilePenLine` with no empty slot.
 * Private edits use yellow on navy and shared draft changes use white; both turn dark on
 * the yellow focus fill.
 */
export function NavigationChangeIcons({
  cues,
  focusGroup,
  inlineEnd = false,
}: NavigationChangeIconsProps) {
  const active = NAVIGATION_CHANGE_CUE_DEFINITIONS.filter(
    ({ key }) => cues[key],
  )
  if (active.length === 0) return null
  const privateColourClasses =
    focusGroup === "entry"
      ? "text-focus group-focus-visible/entry:text-focus-foreground"
      : "text-focus group-focus-visible/button:text-focus-foreground"
  return (
    <span
      aria-hidden="true"
      data-slot="navigation-change-icons"
      data-icon={inlineEnd ? "inline-end" : undefined}
      className={cn(
        "ms-auto inline-flex shrink-0 items-center gap-1.5",
        // Button variant="navigation" carries a 1 px transparent border; nudge 1 px so
        // closed-family icons align pixel-for-pixel with borderless roadmap rows (2C1D).
        inlineEnd && "-me-px",
      )}
    >
      {active.map(({ key, icon: Icon }) => (
        <Icon
          key={key}
          data-cue={key}
          className={cn(
            "size-4 shrink-0",
            key === "privateEdits" && privateColourClasses,
          )}
        />
      ))}
    </span>
  )
}

type RoadmapCueStateKey =
  | "roadmaps.navigation.changeStatePrivate"
  | "roadmaps.navigation.changeStateDraft"
  | "roadmaps.navigation.changeStateBoth"

function roadmapCueStateKey(
  cues: RoadmapChangeCues | undefined,
): RoadmapCueStateKey | null {
  if (!cues) return null
  if (cues.privateEdits && cues.unpublishedDraft) {
    return "roadmaps.navigation.changeStateBoth"
  }
  if (cues.privateEdits) return "roadmaps.navigation.changeStatePrivate"
  if (cues.unpublishedDraft) return "roadmaps.navigation.changeStateDraft"
  return null
}

type RoadmapCueReasonKey =
  | "roadmaps.privateEdits.cue"
  | "roadmaps.draftStatus.unpublishedChanges"
  | "roadmaps.navigation.changeReasonsBoth"

function roadmapCueReasonKey(
  cues: RoadmapChangeCues | undefined,
): RoadmapCueReasonKey | null {
  if (!cues) return null
  if (cues.privateEdits && cues.unpublishedDraft) {
    return "roadmaps.navigation.changeReasonsBoth"
  }
  if (cues.privateEdits) return "roadmaps.privateEdits.cue"
  if (cues.unpublishedDraft) return "roadmaps.draftStatus.unpublishedChanges"
  return null
}

/**
 * What a screen reader reads, and a tooltip says, for an entry: its name, and for a
 * roadmap with changes the whole phrase, as its mark shows nothing in words. A roadmap's
 * English title in Welsh stays marked in it.
 */
function spokenName({ name, nameLang, mark }: NavigationEntryShape): ReactNode {
  const shown = <ShownText content={{ text: name, lang: nameLang }} />
  if ("colour" in mark) {
    const cueKey = roadmapCueStateKey(mark.cues)
    if (cueKey !== null) {
      return <Trans i18nKey={cueKey} components={{ name: shown }} />
    }
    if (mark.unpublished) {
      return (
        <Trans
          i18nKey="roadmaps.navigation.changed"
          components={{ name: shown }}
        />
      )
    }
  }
  return shown
}

interface EntryLabelProps extends NavigationEntryShape {
  /** What a screen reader reads where the name is shown in part or with a mark. */
  spoken: ReactNode
}

/**
 * What the entry shows: its mark and name; in a rail, its mark alone, a page's name read
 * after its icon and a roadmap's title after the initials that begin its name.
 */
function EntryLabel({ rail, name, nameLang, mark, spoken }: EntryLabelProps) {
  const { t } = useTranslation()
  if ("icon" in mark) {
    return (
      <>
        {mark.icon}
        <span className={rail ? "sr-only" : "min-w-0 wrap-break-word"}>
          {name}
        </span>
      </>
    )
  }
  if ("count" in mark) {
    // The count's sentence is the name, which begins with the number shown (WCAG 2.5.3).
    return rail ? (
      <>
        <span
          aria-hidden="true"
          className="inline-grid size-8 place-items-center rounded-full border border-sidebar-border text-body-xs font-bold"
        >
          {mark.count}
        </span>
        <span className="sr-only">{name}</span>
      </>
    ) : (
      <>
        {mark.activeBar && (
          <span
            aria-hidden="true"
            data-slot="active-filter-bar"
            className="pointer-events-none absolute inset-y-0 start-0 w-1 rounded-s-lg bg-focus group-focus-visible/entry:hidden"
          />
        )}
        {mark.dot && <UnpublishedDot className={dotClasses} />}
        <span className="min-w-0 wrap-break-word">{name}</span>
        {mark.narrows && (
          <ListFilterIcon
            aria-hidden="true"
            className="ms-auto size-4 shrink-0"
          />
        )}
      </>
    )
  }
  const unpublished = mark.unpublished === true
  const cues = mark.cues
  const hasCues = cues !== undefined && hasAnyChangeCue(cues)
  const reasonKey = !rail && mark.showReason ? roadmapCueReasonKey(cues) : null
  const hasSpokenState = unpublished || hasCues
  return (
    <>
      <RoadmapSwatch colour={mark.colour} solid={mark.solidSwatch} />
      {rail ? (
        <>
          {/* The initials shown begin its name, so speech input can say them (WCAG 2.5.3). */}
          <span className="text-body-xs font-bold">{mark.initials}</span>{" "}
          <span className="sr-only">{spoken}</span>
          {unpublished && <EntryDot rail />}
        </>
      ) : reasonKey !== null ? (
        <>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex min-w-0 items-center gap-2">
              <span
                lang={nameLang}
                aria-hidden="true"
                className="min-w-0 wrap-break-word"
              >
                <FoundName name={name} found={mark.found ?? null} />
              </span>
              {cues && <NavigationChangeIcons cues={cues} focusGroup="entry" />}
            </span>
            <span
              aria-hidden="true"
              data-slot="navigation-change-reason"
              className="text-body-xs font-normal wrap-break-word"
            >
              {t(reasonKey)}
            </span>
          </span>
          <span className="sr-only">{spoken}</span>
        </>
      ) : (
        <>
          <span
            lang={nameLang}
            aria-hidden={hasSpokenState || undefined}
            className="min-w-0 wrap-break-word"
          >
            <FoundName name={name} found={mark.found ?? null} />
          </span>
          {hasSpokenState && <span className="sr-only">{spoken}</span>}
          {unpublished && <EntryDot rail={false} />}
          {cues && <NavigationChangeIcons cues={cues} focusGroup="entry" />}
        </>
      )}
    </>
  )
}

/** A name with the part a search found underlined, read as the name alone. */
function FoundName({ name, found }: { name: string; found: FoundPart | null }) {
  if (!found) return name
  return (
    <>
      {name.slice(0, found.start)}
      <span className="underline decoration-2 underline-offset-3">
        {name.slice(found.start, found.end)}
      </span>
      {name.slice(found.end)}
    </>
  )
}

interface EntryItemProps extends NavigationEntryShape {
  /** The entry's element around its label: a link, or the text of one. */
  around: (label: ReactNode) => ReactElement
}

/**
 * One destination's list entry: its mark and name in full; in a rail its mark, with its
 * name in a tooltip as it is pointed at or focused.
 */
function EntryItem({ rail, name, nameLang, mark, around }: EntryItemProps) {
  const spoken = spokenName({ rail, name, nameLang, mark })
  const entry = around(
    <EntryLabel
      rail={rail}
      name={name}
      nameLang={nameLang}
      mark={mark}
      spoken={spoken}
    />,
  )
  return (
    <li className={entryClasses}>
      {rail ? (
        <Tooltip>
          <TooltipTrigger render={entry} />
          <TooltipContent side="right">{spoken}</TooltipContent>
        </Tooltip>
      ) : (
        entry
      )}
    </li>
  )
}

/**
 * One destination of the shell's navigation, in its list's entry: its mark and name in
 * full; in a rail its mark, with its name in a tooltip as it is pointed at or focused.
 * Takes the router `Link`'s props, `to` first, and marks the current page as it does.
 */
function NavigationEntry({
  rail,
  name,
  nameLang,
  mark,
  ...anchor
}: NavigationEntryProps) {
  return (
    <EntryItem
      rail={rail}
      name={name}
      nameLang={nameLang}
      mark={mark}
      around={(label) => (
        <a {...anchor} className={linkClasses(rail, mark)}>
          {label}
        </a>
      )}
    />
  )
}

export const NavigationLink = createLink(NavigationEntry)

/**
 * An entry that says something and leads nowhere, drawn as a link is: the count of
 * changes while there is no roadmap to lead to, and no button to press.
 */
export function NavigationText({ rail, name, mark }: NavigationEntryShape) {
  return (
    <EntryItem
      rail={rail}
      name={name}
      mark={mark}
      around={(label) => (
        <span className={boxClasses(rail, mark)}>{label}</span>
      )}
    />
  )
}

interface NavigationButtonProps extends NavigationEntryShape {
  /**
   * Whether it is pressed, to sight and to a screen reader; none in a rail, where pressing
   * always opens.
   */
  pressed: boolean | undefined
  onPress: () => void
  onFocus?: FocusEventHandler<HTMLButtonElement> | undefined
  onBlur?: FocusEventHandler<HTMLButtonElement> | undefined
  /** Takes focus as it shows, where the Product Lead pressed its rail form. */
  ref?: Ref<HTMLButtonElement>
}

/**
 * An entry that does something rather than leads somewhere, drawn as a link is, and
 * pressed or not as a toggle: the count of matching roadmaps while two or more qualify,
 * which shows only those roadmaps (STY-063, STY-219). A plain `<button>` in the links'
 * classes, not `Button variant="navigation"`, whose bold type and press shift would set it
 * apart from the entries around it.
 */
export function NavigationButton({
  rail,
  name,
  mark,
  pressed,
  onPress,
  onFocus,
  onBlur,
  ref,
}: NavigationButtonProps) {
  return (
    <EntryItem
      rail={rail}
      name={name}
      mark={mark}
      around={(label) => (
        <button
          ref={ref}
          type="button"
          aria-pressed={pressed}
          onClick={onPress}
          onFocus={onFocus}
          onBlur={onBlur}
          className={cn(linkClasses(rail, mark), "w-full text-start")}
        >
          {label}
        </button>
      )}
    />
  )
}
