import type { ComponentProps } from "react"

import { cn } from "@/lib/utils"

/** Width cap shared by `PageContainer` and full-bleed pinned headers (`FramedPaperSnapshot`). */
export const PAGE_CONTAINER_WIDTH_CLASSES = "mx-auto w-full max-w-300"

/** Horizontal padding `PageContainer` places around page content (16px phone, 40px desktop). */
const PAGE_CONTAINER_PADDING_CLASSES = "px-4 md:px-10"

/** Vertical padding `AppShell` places inside `<main>`'s `PageContainer`. */
export const MAIN_CONTENT_PADDING_CLASSES = "pt-6 pb-8 sm:pt-8"

/**
 * Negative margins cancelling `PAGE_CONTAINER_PADDING_CLASSES` and
 * `MAIN_CONTENT_PADDING_CLASSES` so a full-bleed surface (`FramedPaperSnapshot`) sits
 * flush against the shell's edges. Keep in step with those two constants above.
 */
export const PAGE_CONTAINER_BLEED_CLASSES =
  "-mx-4 -mt-6 -mb-8 sm:-mt-8 md:-mx-10"

/**
 * DHCW's wide container (`nhsw-fluid-container` in a 1200px page): at most 1200px, with 16px
 * margins on a phone and 40px from desktop. The header, banner, footer and every page sit
 * in one so their left edges line up.
 */
export function PageContainer({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="page-container"
      className={cn(
        PAGE_CONTAINER_WIDTH_CLASSES,
        PAGE_CONTAINER_PADDING_CLASSES,
        className,
      )}
      {...props}
    />
  )
}
