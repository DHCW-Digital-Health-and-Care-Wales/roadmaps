// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. The look is the
// alert dialog's, DHCW's timeout dialog (src/components/content/_timeout-modal.scss at
// the pinned release): 24px padding, a grey border, square 4px corners, the popup shadow
// menus use and a dimmed page (`bg-overlay`). It holds a form, so it is wider, at most
// 32rem, and never taller than the screen. On a phone it fills the width from the foot of
// the screen (EPC-011, _The dialogs_). The header and footer are left-aligned, the title
// is DHCW's `text-heading-m` and the description body text; buttons sit inline in their
// DOM order, wrapping on a phone. The corner close button is shared with
// `AlertDialogContent` via `DialogCornerClose` (CHO-024, CHO-110): its hidden label is
// the caller's `closeLabel`, since `components/ui` carries no copy, and `DialogTitle`
// keeps clear of it (`pe-10`) with `outline-none focus-visible:focus-ring` so multi-step
// dialogs can focus a heading (`tabIndex={-1}`, STY-217). Upstream's footer "Close",
// backdrop blur and muted footer band are gone. `DialogClose` is the secondary button.
// `DialogTrigger`, which nothing uses, is left out (knip).
//
// A dialog is a header, a body and a footer (EPC-019). On a screen with room for it (the
// `pinned` variant in globals.css) the header and footer stay put, each set apart by a
// hairline, and only the body scrolls, so the title, the close button and the buttons
// stay in view. Narrower or shorter, the whole popup scrolls as one piece, as it did
// before, and the padding stays the popup's. A header over two fifths of the screen (a
// very long title) scrolls itself, so the footer stays in view. Pinned, the popup clips
// its overflow rather than hiding it, so it is no scroll box: the body's hidden labels
// reach past its foot, and a scroll into view would take it there, its title out of
// view and out of reach (DEF-026). A dialog with no body (a question: its description
// is in the header) has one hairline between its header and its footer.
//
// `position="right"` (STY-077) sets the same dialog along the screen's right edge, full
// height and as wide, sliding in as the navigation drawer does. It is a position, not a
// second component: the forms, the pinned parts and the close button serve both. Under
// `sm` it is the dialog's bottom sheet either way, so a phone is unchanged. Features open
// it as `SidePanel` (components/layout/side-panel.tsx), which sets how it closes.
//
// `position="top"` (STY-323) is for a box to type in with a list under it: it fills a
// phone's screen down to the phone's own keyboard, and from `sm` up hangs from the top.
//
// `position="top"` (STY-323) is for a box with a list under it that grows: it fills a
// phone's screen, and from `sm` hangs from the top, so that the box stays where it is. Its
// one child lays itself out to the edges and scrolls what it needs to, and it opens and
// closes at once, as a menu's list does.
import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { useMediaQuery, WIDER_THAN_A_PHONE } from "@/lib/use-media-query"
import { useVisibleHeight } from "@/lib/use-visible-height"
import { cn } from "@/lib/utils"

import { Button } from "@/components/ui/button"
import { DialogCornerClose } from "@/components/ui/dialog-corner-close"
import { useScrollableRegionFocus } from "@/components/ui/use-scrollable-region-focus"

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  className,
  variant = "secondary",
  size = "default",
  ...props
}: DialogPrimitive.Close.Props &
  Pick<React.ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <DialogPrimitive.Close
      data-slot="dialog-close"
      className={cn(className)}
      render={<Button variant={variant} size={size} />}
      {...props}
    />
  )
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-overlay duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className,
      )}
      {...props}
    />
  )
}

/**
 * What a position adds to the popup's phone layout, the bottom sheet: how it sits from `sm`
 * up and, for `top`, the whole screen on a phone. `useHeightInView` goes with `top`.
 */
const POSITION_CLASSES = {
  center:
    "sm:inset-x-4 sm:top-1/2 sm:bottom-auto sm:max-w-lg sm:-translate-y-1/2 sm:rounded-lg sm:data-open:zoom-in-95 sm:data-closed:zoom-out-95",
  right:
    "sm:inset-y-0 sm:right-0 sm:left-auto sm:mx-0 sm:h-full sm:max-h-none sm:w-full sm:max-w-lg sm:rounded-none sm:border-y-0 sm:border-r-0 sm:data-open:slide-in-from-right-10 sm:data-closed:slide-out-to-right-10",
  top: "top-0 max-h-none gap-0 overflow-hidden rounded-none border-0 p-0 data-open:animate-none data-closed:animate-none sm:inset-x-4 sm:top-4 sm:bottom-auto sm:max-h-[calc(100dvh-2rem)] sm:max-w-2xl sm:rounded-lg sm:border",
} as const

type DialogPosition = keyof typeof POSITION_CLASSES

/**
 * The height that keeps the end of a dialog at the `top` above a phone's keyboard, which CSS
 * can't tell: all that is in view on a phone and, from `sm` up, less `sm:top-4` twice.
 */
function useHeightInView(
  position: DialogPosition,
): string | number | undefined {
  const visible = useVisibleHeight()
  const wider = useMediaQuery(WIDER_THAN_A_PHONE)
  if (position !== "top" || visible === null) return undefined
  return wider ? `calc(${String(visible)}px - 2rem)` : visible
}

function DialogContent({
  className,
  children,
  closeLabel,
  closeDisabled = false,
  showCloseButton = true,
  position = "center",
  ...props
}: DialogPrimitive.Popup.Props & {
  /** The corner close button's name, for a screen reader: it shows an icon only. */
  closeLabel: string
  /** A write is under way: the button waits, as the form's Cancel does. */
  closeDisabled?: boolean
  /** Upstream's switch. Off, `DialogTitle` still keeps its `pe-10` clear of the corner. */
  showCloseButton?: boolean
  /**
   * Where it sits from `sm` up: in the middle of the screen, along its right edge, or at its
   * top, which fills a phone's screen.
   */
  position?: DialogPosition
}) {
  const heightInView = useHeightInView(position)
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[calc(100dvh-2rem)] flex-col gap-4 overflow-y-auto rounded-t-lg border border-border bg-popover p-6 text-popover-foreground shadow-popup duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 pinned:gap-0 pinned:overflow-clip pinned:p-0",
          POSITION_CLASSES[position],
          className,
        )}
        style={{ maxHeight: heightInView }}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogCornerClose
            as={DialogPrimitive.Close}
            dataSlot="dialog-close-button"
            label={closeLabel}
            disabled={closeDisabled}
          />
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

/**
 * Where the header's `DialogTitle` gives its id, so the header can be named by it while it
 * scrolls: the title's id is the caller's own where it sets one (`ItemDialog`).
 */
const DialogHeaderTitleContext = React.createContext<
  ((id: string | undefined) => void) | null
>(null)

/**
 * Pinned, a header over two fifths of the screen scrolls. It may hold nothing focusable, so
 * it is then a stop in the tab order (CHO-026), first in the dialog, so focus starts on it
 * as the dialog opens: a region named by its title, with the `focus-ring`, that the arrow
 * keys scroll. A header that fits is no stop.
 *
 * The pinned popup clips the ring's outline at its top and sides, so a header that scrolls
 * stands 3px inside them: as much less top padding and height, so its text, its foot and
 * the point at which it scrolls stay where they were (a change there would make it stop
 * and start scrolling as it measured itself). Its ring shows whole. It takes no `ref`:
 * its own measures it.
 */
function DialogHeader({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "ref">) {
  const headerRef = React.useRef<HTMLDivElement>(null)
  const [titleId, setTitleId] = React.useState<string>()
  const region = useScrollableRegionFocus(headerRef)
  return (
    <div
      ref={headerRef}
      data-slot="dialog-header"
      className={cn(
        "flex flex-col gap-2 text-left outline-none focus-visible:focus-ring pinned:max-h-[40dvh] pinned:shrink-0 pinned:overflow-y-auto pinned:border-b pinned:border-border pinned:px-6 pinned:pt-6 pinned:pb-4 pinned:has-[+[data-slot=dialog-footer]]:border-b-0",
        region &&
          "pinned:mx-0.75 pinned:mt-0.75 pinned:max-h-[calc(40dvh-3px)] pinned:px-5.25 pinned:pt-5.25",
        className,
      )}
      {...region}
      aria-labelledby={region && titleId}
      {...props}
    >
      <DialogHeaderTitleContext value={setTitleId}>
        {children}
      </DialogHeaderTitleContext>
    </div>
  )
}

/** What a dialog is for: the part that scrolls once the header and footer are pinned. */
function DialogBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-body"
      className={cn(
        "flex flex-col gap-4 pinned:min-h-0 pinned:grow pinned:overflow-y-auto pinned:px-6 pinned:py-4",
        className,
      )}
      {...props}
    />
  )
}

/**
 * A body with nothing focusable in it, such as a question before a change. While it
 * scrolls it is a tab stop, as the header is: a region the caller names, that the arrow
 * keys scroll. It stands 3px inside the popup's sides, with as much less padding, so they
 * don't clip its `focus-ring`.
 */
function DialogTextBody({
  ref,
  className,
  "aria-labelledby": labelledBy,
  ...props
}: Omit<React.ComponentProps<"div">, "ref"> & {
  ref: React.RefObject<HTMLDivElement | null>
  "aria-labelledby": string
}) {
  const region = useScrollableRegionFocus(ref)
  return (
    <DialogBody
      ref={ref}
      className={cn(
        "outline-none focus-visible:focus-ring pinned:mx-0.75 pinned:px-5.25",
        className,
      )}
      {...region}
      aria-labelledby={region && labelledBy}
      {...props}
    />
  )
}

/**
 * A dialog's form, which holds its body and its footer so Done and Cancel submit it: it
 * is the column the footer is pinned in. Its header is outside it, in `DialogContent`.
 */
function DialogForm({ className, ...props }: React.ComponentProps<"form">) {
  return (
    <form
      data-slot="dialog-form"
      className={cn(
        "flex flex-col gap-4 pinned:min-h-0 pinned:grow pinned:gap-0",
        className,
      )}
      {...props}
    />
  )
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-wrap gap-3 pinned:shrink-0 pinned:border-t pinned:border-border pinned:px-6 pinned:pt-4 pinned:pb-6",
        className,
      )}
      {...props}
    />
  )
}

function DialogTitle({ className, id, ...props }: DialogPrimitive.Title.Props) {
  const ownId = React.useId()
  const titleId = id ?? ownId
  const giveHeaderTitleId = React.use(DialogHeaderTitleContext)
  React.useLayoutEffect(() => {
    giveHeaderTitleId?.(titleId)
    return () => giveHeaderTitleId?.(undefined)
  }, [giveHeaderTitleId, titleId])
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      id={titleId}
      className={cn(
        "pe-10 text-heading-m text-pretty outline-none focus-visible:focus-ring",
        className,
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-body text-pretty *:[a]:underline *:[a]:underline-offset-3",
        className,
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogForm,
  DialogHeader,
  DialogTextBody,
  DialogTitle,
}
