import type { ComponentProps } from "react"

import { cn } from "@/lib/utils"

/** Width cap shared by `PageContainer` and full-bleed pinned headers (`FramedPaperSnapshot`). */
export const PAGE_CONTAINER_WIDTH_CLASSES = "mx-auto w-full max-w-300"

/** Vertical spacing `AppShell` places inside `<main>`'s `PageContainer`. */
export const MAIN_CONTENT_PADDING_CLASSES = "pt-6 pb-8 sm:pt-8"

/**
 * Negative margins cancelling `PageContainer`'s horizontal margins and `AppShell`'s
 * `MAIN_CONTENT_PADDING_CLASSES` so a full-bleed surface (such as `FramedPaperSnapshot`)
 * sits flush against the shell's edges from one shared source of truth.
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
      className={cn(PAGE_CONTAINER_WIDTH_CLASSES, "px-4 md:px-10", className)}
      {...props}
    />
  )
}
