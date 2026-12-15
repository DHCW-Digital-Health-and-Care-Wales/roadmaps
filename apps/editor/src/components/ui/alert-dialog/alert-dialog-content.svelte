<script lang="ts">
  // Overrides `bits-ui`'s `AlertDialogPrimitive.Content` default opening-focus policy
  // (which focuses the outer `[role="alertdialog"]` container) so an alert dialog without
  // an explicit `initialFocus` moves focus to its first enabled visible control, matching
  // `DialogContent` / `SheetContent` and falling back to the container only when none
  // exists (ADR-010).
  import { AlertDialog as AlertDialogPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  import { cssomStyle, stripStyleProp } from "../csp-style"

  import {
    applyCloseAutoFocus,
    applyOpenAutoFocus,
    type FocusTarget,
    restoreCloseFocusOnUnmount,
  } from "../focus-target"
  import { hideModalBackground } from "../modal-background"

  type AlertDialogContentProps = Omit<
    AlertDialogPrimitive.ContentProps,
    "class" | "child"
  > & {
    class?: string | undefined
    /** Where focus lands when the dialog opens. */
    initialFocus?: FocusTarget
    /** Where focus returns when the dialog closes. */
    finalFocus?: FocusTarget
  }

  let {
    class: className,
    children,
    initialFocus,
    finalFocus,
    onOpenAutoFocus,
    onCloseAutoFocus,
    ref = $bindable(null),
    ...restProps
  }: AlertDialogContentProps = $props()

  const TABBABLE_SELECTOR =
    'button:not(:disabled), [href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

  function isVisibleControl(element: HTMLElement, root: HTMLElement): boolean {
    if (
      element.tabIndex < 0 ||
      element.matches(":disabled") ||
      element.closest("[inert]") !== null
    ) {
      return false
    }
    let node: HTMLElement | null = element
    while (node) {
      if (node.hidden || getComputedStyle(node).display === "none") {
        return false
      }
      if (node === root) break
      node = node.parentElement
    }
    return true
  }

  function findFirstTabbable(root: HTMLElement): HTMLElement | null {
    for (const candidate of root.querySelectorAll<HTMLElement>(
      TABBABLE_SELECTOR,
    )) {
      if (isVisibleControl(candidate, root)) {
        return candidate
      }
    }
    return null
  }

  function applyDefaultOpenFocus(event: Event) {
    if (event.defaultPrevented) return
    event.preventDefault()
    const target = ref ? (findFirstTabbable(ref) ?? ref) : null
    if (target?.isConnected) {
      target.focus({ preventScroll: true })
    }
  }

  function handleOpenAutoFocus(event: Event) {
    onOpenAutoFocus?.(event)
    if (event.defaultPrevented) return
    applyOpenAutoFocus(event, initialFocus)
    applyDefaultOpenFocus(event)
  }

  function handleCloseAutoFocus(event: Event) {
    onCloseAutoFocus?.(event)
    if (event.defaultPrevented) return
    applyCloseAutoFocus(event, finalFocus)
  }

  const restoreCloseFocus = restoreCloseFocusOnUnmount(() => finalFocus)
</script>

<AlertDialogPrimitive.Portal>
  <AlertDialogPrimitive.Overlay>
    {#snippet child({ props, open })}
      <div
        {@attach cssomStyle(props.style)}
        {...stripStyleProp(props)}
        data-slot="alert-dialog-overlay"
        data-open={open ? "" : undefined}
        data-closed={!open ? "" : undefined}
        class="fixed inset-0 isolate z-50 bg-overlay duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
      ></div>
    {/snippet}
  </AlertDialogPrimitive.Overlay>
  <AlertDialogPrimitive.Content
    bind:ref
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
        data-slot="alert-dialog-content"
        data-open={open ? "" : undefined}
        data-closed={!open ? "" : undefined}
        class={cn(
          "fixed inset-x-4 top-1/2 z-50 mx-auto flex max-h-[calc(100dvh-2rem)] max-w-100 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-lg border border-border bg-popover p-6 text-popover-foreground shadow-popup duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className,
        )}
      >
        {@render children?.()}
      </div>
    {/snippet}
  </AlertDialogPrimitive.Content>
</AlertDialogPrimitive.Portal>
