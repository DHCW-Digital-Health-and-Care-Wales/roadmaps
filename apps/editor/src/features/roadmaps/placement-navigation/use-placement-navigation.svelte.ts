import { usePinnedHeight } from "@/components/layout/pinning.svelte"
import type { PlacementOrder } from "@/domain/roadmap/roadmap-changes"

import type { PageItem } from "../editing/pending-types"
import type { RoadmapItemGroups } from "../group-roadmap-items"
import {
  type JumpTarget,
  jumpTargetHeadingId,
  type JumpTargetSummary,
  summariseJumpTargets,
} from "./jump-targets"

/**
 * A roadmap's placement navigation (STY-053): where it goes, where the page is, and how
 * to move it.
 */
export interface PlacementNavigation {
  /** The page's jump targets in page order, with their counts and pending marks. */
  readonly summaries: readonly JumpTargetSummary[]
  /**
   * The target whose part of the page is at the top of the screen, under the stuck
   * header (S3): the one last jumped to while the page stays where the jump left it, and
   * none above the first (D8).
   */
  readonly current: JumpTarget | null
  /** Scrolls `target`'s heading to the top of the screen and moves focus to it (S1). */
  readonly jump: (target: JumpTarget) => void
  /**
   * Scrolls `target`'s heading to the top of the screen as `jump` does, leaving focus
   * where it is: the page's items drawn in another view keep the placement in view
   * (STY-067 S3).
   */
  readonly align: (target: JumpTarget) => void
}

/** A jump, and where it left the page. */
interface Jump {
  target: JumpTarget
  scrollY: number
}

const NO_ORDERS: readonly PlacementOrder[] = []

/**
 * The placement navigation of a page whose items `groups` holds, with `orders`, the
 * roadmap's pending orders (`summariseJumpTargets`). It follows which target the page
 * is in, and jumps to one. A jump changes no address (D8, ADR-004): it scrolls the
 * target's heading clear of the pinned header and focuses it. The first jump can
 * come before the row has ever stuck, when its height is not yet known: once it is,
 * the heading is aligned again, unless the page has scrolled since.
 */
export function usePlacementNavigation(
  groups: RoadmapItemGroups<PageItem> | (() => RoadmapItemGroups<PageItem>),
  orders:
    readonly PlacementOrder[] | (() => readonly PlacementOrder[]) = NO_ORDERS,
): PlacementNavigation {
  const getGroups = typeof groups === "function" ? groups : () => groups
  const getOrders = typeof orders === "function" ? orders : () => orders

  const summaries = $derived(summariseJumpTargets(getGroups(), getOrders()))
  const targets = $derived(summaries.map(({ target }) => target))
  const top = usePinnedHeight("top")

  let lastJump: Jump | null = null
  let current = $state<JumpTarget | null>(null)

  $effect(() => {
    const activeTargets = targets
    const pinnedTop = top.current
    let frame = 0
    const follow = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        // A scroll that moved the page from where a jump left it ends the jump, as
        // does its target leaving the page (the unplaced items, once placed).
        if (
          lastJump?.scrollY !== window.scrollY ||
          !activeTargets.includes(lastJump.target)
        ) {
          lastJump = null
        }
        current = lastJump?.target ?? targetAtTop(activeTargets, pinnedTop)
      })
    }
    follow()
    window.addEventListener("scroll", follow, { passive: true })
    window.addEventListener("resize", follow)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", follow)
      window.removeEventListener("resize", follow)
    }
  })

  // The stuck header's height is known, or has changed: the jump's heading goes under it.
  $effect.pre(() => {
    const pinnedTop = top.current
    if (lastJump) {
      lastJump = alignHeading(lastJump.target, pinnedTop)
    }
  })

  const align = (target: JumpTarget) => {
    lastJump = alignHeading(target, top.current)
    if (lastJump) current = target
  }
  const jump = (target: JumpTarget) => {
    align(target)
    headingOf(target)?.focus({ preventScroll: true })
  }

  return {
    get summaries() {
      return summaries
    },
    get current() {
      return current
    },
    jump,
    align,
  }
}

function headingOf(target: JumpTarget): HTMLElement | null {
  return document.getElementById(jumpTargetHeadingId(target))
}

/** Scrolls `target`'s heading to `top`, the pinned height; says where that left the page. */
function alignHeading(target: JumpTarget, top: number): Jump | null {
  const heading = headingOf(target)
  if (!heading) return null
  window.scrollTo({
    top: window.scrollY + heading.getBoundingClientRect().top - top,
    behavior: "instant",
  })
  return { target, scrollY: window.scrollY }
}

/**
 * The last of `targets` whose heading has reached `top`, the pinned height, or none
 * while the first is still below it. A pixel's leeway absorbs subpixel layout; a
 * heading with no box is not laid out, so reaches nothing.
 */
function targetAtTop(
  targets: readonly JumpTarget[],
  top: number,
): JumpTarget | null {
  let reached: JumpTarget | null = null
  for (const target of targets) {
    const box = headingOf(target)?.getBoundingClientRect()
    if (box && box.height > 0 && box.top <= top + 1) reached = target
  }
  return reached
}
