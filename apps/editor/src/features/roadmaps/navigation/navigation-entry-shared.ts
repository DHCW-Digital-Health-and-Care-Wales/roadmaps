import type { LucideIcon } from "@lucide/svelte"

import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import { cn } from "@/lib/utils"

import type { FoundPart } from "./narrow-roadmaps"

/**
 * How the navigation is drawn: in `full`, beside the page or in its drawer, or folded to
 * a `rail` of icons (matches `AppShell`'s `NavigationForm`).
 */
export type NavigationForm = "full" | "rail"

/** What marks a destination beside its name, and alone in a rail. */
export type NavigationMark =
  /** A page's icon, shown in both forms. */
  | { icon: LucideIcon }
  /**
   * A roadmap's colour as a strip, and in a rail its initials in place of its title; a dot
   * after it while it has unpublished changes (STY-055 D1), which its name then says; in
   * full, the part of its title the navigation's search found, underlined (STY-061 S1).
   */
  | {
      colour: string | null
      initials: string
      unpublished?: boolean
      found?: FoundPart | null
    }
  /**
   * A number in a circle in a rail, and a dot beside the name in full; `narrows` ends it
   * with a filter's icon in full, for the count that narrows the list (STY-063).
   */
  | { count: number; narrows?: boolean }

/** What every entry takes, a link or the text that stands where one cannot lead. */
export interface NavigationEntryShape {
  /** Folded to a rail: the mark, the name in a tooltip and, beyond the initials, read only. */
  rail: boolean
  name: string
  /** The shown name's `lang`: set only for a roadmap's English title in Welsh. */
  nameLang?: ContentLanguage | undefined
  mark: NavigationMark
}

/**
 * The entry holding the current page, or a pressed button, is DHCW's active blue. The
 * entry carries it, not the link: on the link it would sort after the focus fill and hide
 * it (ADR-010).
 */
export const entryClasses =
  "rounded-lg has-[[aria-current=page]]:bg-sidebar-accent has-[[aria-pressed=true]]:bg-sidebar-accent"

/**
 * What a link and the text beside the links share: their size and place for the mark.
 * In a rail, icons and count circles sit centred while roadmap entries start-align so
 * every colour strip and pair of initials forms one column regardless of letter widths
 * (DEF-072).
 */
export function boxClasses(rail: boolean, mark: NavigationMark): string {
  const baseClasses =
    "relative flex min-h-10 items-center gap-2 rounded-lg py-2"
  if (!rail) return cn(baseClasses, "px-2")
  return cn(
    baseClasses,
    "colour" in mark ? "ps-1.5 pe-1" : "justify-center px-1",
  )
}

/**
 * A link on navy: white, DHCW's active blue on hover, yellow when focused, and bold for
 * the current page. Its dot turns dark while the link is yellow (`dotClasses`).
 */
export function linkClasses(rail: boolean, mark: NavigationMark): string {
  return cn(
    boxClasses(rail, mark),
    "group/entry outline-none hover:bg-sidebar-accent focus-visible:focus-fill aria-[current=page]:font-bold",
  )
}

/** DHCW's yellow on navy, dark on the link's own yellow while it is focused. */
export const dotClasses =
  "bg-focus group-focus-visible/entry:bg-focus-foreground"
