<script lang="ts">
  import { onDestroy } from "svelte"

  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import {
    DEFAULT_NAVIGATION_WIDTH,
    MAX_NAVIGATION_WIDTH,
    MIN_NAVIGATION_WIDTH,
    clampNavigationWidth,
  } from "./navigation-preference"

  /** How far an arrow key moves the edge, in px (STY-064 D2). */
  const KEY_STEP = 16

  export interface NavigationResizeHandleProps {
    /** The navigation's width now, in px. */
    width: number
    /** The width the edge asks for, within the limits, while it is dragged or keyed. */
    onResize: (width: number) => void
    /** The width the edge settled on, for the shell to keep. */
    onResizeEnd: (width: number) => void
  }

  /**
   * The open navigation's right edge, a window splitter (WAI-ARIA): dragged by pointer or
   * finger, moved by the arrow keys, Home and End, and put back to its starting width by a
   * double-click (STY-064). Hand-built, not shadcn's `resizable`, which sizes panels in
   * percentages of a group, while the bars pinned outside the navigation read its width in
   * px as `--navigation-width` (D4). The line is thin, its hit area wider, and wider again
   * under a finger.
   */
  const { width, onResize, onResizeEnd }: NavigationResizeHandleProps = $props()
  const { t } = useTranslation()

  // Where the drag began and the width it asked for last; `null` while none is under way.
  let drag: { x: number; width: number; latest: number } | null = null
  let dragging = $state(false)

  // The edge goes with the open navigation (a window narrowed below a desktop, a tablet
  // turned) and takes its pointer's release with it: settle a drag cut short there, so the
  // width it reached is the one kept.
  onDestroy(() => {
    const current = drag
    if (!current) return
    drag = null
    onResizeEnd(current.latest)
  })

  function keyTo(event: KeyboardEvent): number | null {
    switch (event.key) {
      case "ArrowLeft":
        return width - KEY_STEP
      case "ArrowRight":
        return width + KEY_STEP
      case "Home":
        return MIN_NAVIGATION_WIDTH
      case "End":
        return MAX_NAVIGATION_WIDTH
      default:
        return null
    }
  }

  // A change that is made at once: the width asked for is the width kept.
  function setTo(next: number) {
    onResize(next)
    onResizeEnd(next)
  }

  function finish() {
    const current = drag
    if (!current) return
    drag = null
    dragging = false
    onResizeEnd(current.latest)
  }
</script>

<!-- A focusable separator is a widget (WAI-ARIA window splitter), which a11y rules do not know. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  role="separator"
  tabindex={0}
  aria-label={t("layout.navigation.resize")}
  aria-orientation="vertical"
  aria-valuemin={MIN_NAVIGATION_WIDTH}
  aria-valuemax={MAX_NAVIGATION_WIDTH}
  aria-valuenow={width}
  aria-valuetext={t("layout.navigation.width", { width })}
  data-dragging={dragging ? "" : undefined}
  class={cn(
    "group absolute inset-y-0 -right-1.5 z-10 w-3 cursor-col-resize touch-none outline-none select-none pointer-coarse:-right-3 pointer-coarse:w-6",
    "focus-visible:focus-fill",
  )}
  onpointerdown={(event) => {
    if (event.button !== 0) return
    event.preventDefault()
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // A pointer already gone can't be followed: leave the drag unstarted.
      return
    }
    drag = { x: event.clientX, width, latest: width }
    dragging = true
  }}
  onpointermove={(event) => {
    const current = drag
    if (!current) return
    current.latest = clampNavigationWidth(
      current.width + event.clientX - current.x,
    )
    onResize(current.latest)
  }}
  onpointerup={finish}
  onpointercancel={finish}
  onlostpointercapture={finish}
  ondblclick={() => {
    setTo(DEFAULT_NAVIGATION_WIDTH)
  }}
  onkeydown={(event) => {
    const to = keyTo(event)
    if (to === null) return
    event.preventDefault()
    setTo(clampNavigationWidth(to))
  }}
>
  <!-- The line shown under a pointer and while dragged, thinner than its hit area. -->
  <span
    aria-hidden="true"
    class="pointer-events-none absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 group-hover:bg-sidebar-accent group-focus-visible:hidden group-data-dragging:bg-sidebar-accent"
  ></span>
</div>
