// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils; text-body-xs for
// upstream's text-sm. The look follows DHCW's callouts at the pinned release: `info` and
// `success` are the notification banner (a 4px border in the status ink, not DHCW's 6px
// with a header band), `warning` is the warning callout (DHCW's yellow border on a pale
// yellow body) and `destructive` is the error summary (a 4px red border). The layout is a
// flex row, not upstream's grid: an icon, an `AlertContent` holding the title and
// description, and an `AlertAction` that wraps below on a phone. `AlertTitle` can render as
// a heading (`as`, then at `text-heading-m`), for a notice that is a page's only content.
// Each variant sets its own icon colour, so nothing forces `currentColor` on a feature's
// icon. `role` defaults to `alert` and can be `note` for a notice that must not interrupt
// (the status badge has already announced it). `data-variant` carries the variant, as the
// menu item's does.
import { cva, type VariantProps } from "class-variance-authority"

export const alertVariants = cva(
  "group/alert relative flex w-full items-start gap-3 border-4 px-4 py-3 text-left text-body-xs max-sm:flex-wrap [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0",
  {
    variants: {
      variant: {
        info: "border-status-info-border bg-card text-card-foreground [&>svg]:text-status-info-fg",
        success:
          "border-status-success-border bg-card text-card-foreground [&>svg]:text-status-success-fg",
        warning:
          "border-focus bg-status-warning-bg text-status-warning-fg [&>svg]:text-status-warning-fg",
        destructive:
          "border-destructive bg-card text-card-foreground **:data-[slot=alert-title]:text-destructive [&>svg]:text-destructive",
      },
    },
    defaultVariants: {
      variant: "info",
    },
  },
)

/** The names of the alert variants, for tables that map a notice to one. */
export type AlertVariant = NonNullable<
  VariantProps<typeof alertVariants>["variant"]
>
