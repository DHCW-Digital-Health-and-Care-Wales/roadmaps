// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. The look is DHCW's
// timeout dialog (src/components/content/_timeout-modal.scss at the pinned release): at
// most 25rem wide, 24px padding, a grey border, square 4px corners and a dimmed page
// (`bg-overlay`, its backdrop), with the popup shadow menus use. The header and footer are
// left-aligned at every width, the title is DHCW's `text-heading-m` and the description
// body text; buttons sit inline in their DOM order, wrapping on a phone. A dialog taller
// than the screen, as one that lists what it changes can be, scrolls. Upstream's `size`
// prop, `AlertDialogMedia`, backdrop blur and muted footer band are gone. `AlertDialogCancel`
// is the secondary button (upstream's `outline` variant no longer exists). An optional
// `closeLabel` on `AlertDialogContent` adds a corner close button (as `DialogContent`
// does, without carrying copy in `components/ui`) and marks `data-closable` so
// `AlertDialogHeader` clears it. `AlertDialogDescription` adds `layout="stack"` for
// multi-paragraph dialog copy without wrapper elements (CHO-108).
// `AlertDialogTrigger` and `AlertDialogAction`, which nothing uses, are left out (knip).
import * as React from "react"
import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog"
import { cva, type VariantProps } from "class-variance-authority"
import { XIcon } from "lucide-react"
import { cn } from "@/lib/utils"

import { Button } from "@/components/ui/button"

function AlertDialog({ ...props }: AlertDialogPrimitive.Root.Props) {
  return <AlertDialogPrimitive.Root data-slot="alert-dialog" {...props} />
}

function AlertDialogPortal({ ...props }: AlertDialogPrimitive.Portal.Props) {
  return (
    <AlertDialogPrimitive.Portal data-slot="alert-dialog-portal" {...props} />
  )
}

function AlertDialogOverlay({
  className,
  ...props
}: AlertDialogPrimitive.Backdrop.Props) {
  return (
    <AlertDialogPrimitive.Backdrop
      data-slot="alert-dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-overlay duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className,
      )}
      {...props}
    />
  )
}

function AlertDialogContent({
  className,
  children,
  closeLabel,
  ...props
}: AlertDialogPrimitive.Popup.Props & {
  /** When set, adds a corner close button named by this label and clears the header from it. */
  closeLabel?: string
}) {
  return (
    <AlertDialogPortal>
      <AlertDialogOverlay />
      <AlertDialogPrimitive.Popup
        data-slot="alert-dialog-content"
        data-closable={closeLabel ? "" : undefined}
        className={cn(
          "group/alert-dialog-content fixed inset-x-4 top-1/2 z-50 mx-auto flex max-h-[calc(100dvh-2rem)] max-w-100 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-lg border border-border bg-popover p-6 text-popover-foreground shadow-popup duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className,
        )}
        {...props}
      >
        {children}
        {closeLabel && (
          <AlertDialogCancel
            variant="ghost"
            size="icon-sm"
            className="absolute top-4 right-4"
            aria-label={closeLabel}
          >
            <XIcon aria-hidden="true" />
          </AlertDialogCancel>
        )}
      </AlertDialogPrimitive.Popup>
    </AlertDialogPortal>
  )
}

function AlertDialogHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-header"
      className={cn(
        "flex flex-col gap-2 text-left group-data-closable/alert-dialog-content:pr-8",
        className,
      )}
      {...props}
    />
  )
}

function AlertDialogFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-footer"
      className={cn("flex flex-wrap gap-3", className)}
      {...props}
    />
  )
}

function AlertDialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return (
    <AlertDialogPrimitive.Title
      data-slot="alert-dialog-title"
      className={cn("text-heading-m text-pretty", className)}
      {...props}
    />
  )
}

const alertDialogDescriptionVariants = cva(
  "text-body text-pretty *:[a]:underline *:[a]:underline-offset-3",
  {
    variants: {
      layout: {
        default: "",
        stack: "flex flex-col gap-2",
      },
    },
    defaultVariants: {
      layout: "default",
    },
  },
)

function AlertDialogDescription({
  className,
  layout = "default",
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Description> &
  VariantProps<typeof alertDialogDescriptionVariants>) {
  return (
    <AlertDialogPrimitive.Description
      data-slot="alert-dialog-description"
      className={cn(alertDialogDescriptionVariants({ layout }), className)}
      {...props}
    />
  )
}

function AlertDialogCancel({
  className,
  variant = "secondary",
  size = "default",
  ...props
}: AlertDialogPrimitive.Close.Props &
  Pick<React.ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <AlertDialogPrimitive.Close
      data-slot="alert-dialog-cancel"
      className={cn(className)}
      render={<Button variant={variant} size={size} />}
      {...props}
    />
  )
}

export {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
}
