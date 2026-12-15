<script lang="ts">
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
  // `sm` it is the dialog's bottom sheet either way, so a phone is unchanged.
  import { X } from "@lucide/svelte"
  import { Dialog as DialogPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  import { Button } from "../button"
  import { cssomStyle, stripStyleProp } from "../csp-style"
  import {
    applyCloseAutoFocus,
    applyOpenAutoFocus,
    type FocusTarget,
    restoreCloseFocusOnUnmount,
  } from "../focus-target"
  import { hideModalBackground } from "../modal-background"
  import { getDialogContext } from "./dialog-context"

  /** What a position adds from `sm` up to the popup's phone layout, the bottom sheet. */
  const POSITION_CLASSES = {
    center:
      "sm:inset-x-4 sm:top-1/2 sm:bottom-auto sm:max-w-lg sm:-translate-y-1/2 sm:rounded-lg sm:data-open:zoom-in-95 sm:data-closed:zoom-out-95",
    right:
      "sm:inset-y-0 sm:right-0 sm:left-auto sm:mx-0 sm:h-full sm:max-h-none sm:w-full sm:max-w-lg sm:rounded-none sm:border-y-0 sm:border-r-0 sm:data-open:slide-in-from-right-10 sm:data-closed:slide-out-to-right-10",
  } as const

  type DialogPosition = keyof typeof POSITION_CLASSES

  type DialogContentProps = Omit<
    DialogPrimitive.ContentProps,
    "class" | "child"
  > & {
    class?: string | undefined
    /** The corner close button's name, for a screen reader: it shows an icon only. */
    closeLabel: string
    /** A write is under way: the button waits, as the form's Cancel does. */
    closeDisabled?: boolean
    /** Upstream's switch. Off, `DialogTitle` still keeps its `pe-10` clear of the corner. */
    showCloseButton?: boolean
    /** Where it sits from `sm` up: in the middle of the screen, or along its right edge. */
    position?: DialogPosition
    /** Where focus lands when the dialog opens. */
    initialFocus?: FocusTarget
    /** Where focus returns when the dialog closes. */
    finalFocus?: FocusTarget
  }

  let {
    class: className,
    children,
    closeLabel,
    closeDisabled = false,
    showCloseButton = true,
    position = "center",
    initialFocus,
    finalFocus,
    interactOutsideBehavior,
    onOpenAutoFocus,
    onCloseAutoFocus,
    ref = $bindable(null),
    ...restProps
  }: DialogContentProps = $props()

  const dialogContext = getDialogContext()
  const outsideBehavior = $derived(
    interactOutsideBehavior ??
      (dialogContext?.disablePointerDismissal ? "ignore" : "close"),
  )

  function handleOpenAutoFocus(event: Event) {
    onOpenAutoFocus?.(event)
    if (event.defaultPrevented) return
    applyOpenAutoFocus(event, initialFocus, () => ref)
  }

  function handleCloseAutoFocus(event: Event) {
    onCloseAutoFocus?.(event)
    if (event.defaultPrevented) return
    applyCloseAutoFocus(event, finalFocus)
  }

  const restoreCloseFocus = restoreCloseFocusOnUnmount(() => finalFocus)
</script>

<DialogPrimitive.Portal>
  <DialogPrimitive.Overlay>
    {#snippet child({ props, open })}
      <div
        {@attach cssomStyle(props.style)}
        {...stripStyleProp(props)}
        data-slot="dialog-overlay"
        data-open={open ? "" : undefined}
        data-closed={!open ? "" : undefined}
        class="fixed inset-0 isolate z-50 bg-overlay duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
      ></div>
    {/snippet}
  </DialogPrimitive.Overlay>
  <DialogPrimitive.Content
    bind:ref
    interactOutsideBehavior={outsideBehavior}
    onOpenAutoFocus={handleOpenAutoFocus}
    onCloseAutoFocus={handleCloseAutoFocus}
    {...restProps}
  >
    {#snippet child({ props, open })}
      <div
        {@attach open ? hideModalBackground : undefined}
        {@attach restoreCloseFocus}
        {@attach cssomStyle(props.style)}
        {...stripStyleProp(props)}
        data-slot="dialog-content"
        data-position={position}
        data-open={open ? "" : undefined}
        data-closed={!open ? "" : undefined}
        class={cn(
          "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[calc(100dvh-2rem)] flex-col gap-4 overflow-y-auto rounded-t-lg border border-border bg-popover p-6 text-popover-foreground shadow-popup duration-100 outline-none pinned:gap-0 pinned:overflow-clip pinned:p-0 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
          POSITION_CLASSES[position],
          className,
        )}
      >
        {@render children?.()}
        {#if showCloseButton}
          <!--
            Its 32px square ends 16px from the edge, so its icon ends where the form's
            content does (the popup's `p-6`); `top-5.5` centres it on the title's row,
            and `DialogTitle`'s `pe-10` leaves it room. It sits last in DOM order on the
            popup, not in the header, so it is the last tab stop, scrolls with the popup
            on a phone and stays put once pinned.
          -->
          <DialogPrimitive.Close
            data-slot="dialog-close-button"
            disabled={closeDisabled}
          >
            {#snippet child({ props: closeProps })}
              <Button
                {...closeProps}
                variant="ghost"
                size="icon-sm"
                class="absolute top-5.5 right-4"
              >
                <X aria-hidden="true" />
                <!-- The label continues no visible name: it is the whole of the button's. -->
                <span class="sr-only">{closeLabel}</span>
              </Button>
            {/snippet}
          </DialogPrimitive.Close>
        {/if}
      </div>
    {/snippet}
  </DialogPrimitive.Content>
</DialogPrimitive.Portal>
