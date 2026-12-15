<script lang="ts">
  import { Dialog as DialogPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  import { cssomStyle, stripStyleProp } from "../csp-style"

  import {
    applyCloseAutoFocus,
    applyOpenAutoFocus,
    type FocusTarget,
    restoreCloseFocusOnUnmount,
  } from "../focus-target"
  import { hideModalBackground } from "../modal-background"
  import { getSheetContext } from "./sheet-handle.svelte"

  const uid = $props.id()

  type SheetContentProps = Omit<
    DialogPrimitive.ContentProps,
    "class" | "child"
  > & {
    class?: string | undefined
    /** Where focus lands when the sheet opens. */
    initialFocus?: FocusTarget
    /** Where focus returns when the sheet closes. */
    finalFocus?: FocusTarget
  }

  let {
    id,
    class: className,
    children,
    initialFocus,
    finalFocus,
    onOpenAutoFocus,
    onCloseAutoFocus,
    ref = $bindable(null),
    ...restProps
  }: SheetContentProps = $props()

  const contentId = $derived(id ?? uid)
  const handle = getSheetContext()

  $effect.pre(() => {
    if (!handle) return
    handle.contentId = contentId
    return () => {
      if (handle.contentId === contentId) {
        handle.contentId = undefined
      }
    }
  })

  function handleOpenAutoFocus(event: Event) {
    onOpenAutoFocus?.(event)
    if (event.defaultPrevented) return
    applyOpenAutoFocus(event, initialFocus, () => ref)
  }

  function handleCloseAutoFocus(event: Event) {
    onCloseAutoFocus?.(event)
    if (event.defaultPrevented) return
    applyCloseAutoFocus(event, finalFocus, () => handle?.activeTrigger ?? null)
  }

  const restoreCloseFocus = restoreCloseFocusOnUnmount(
    () => finalFocus,
    () => handle?.activeTrigger ?? null,
  )
</script>

<DialogPrimitive.Portal>
  <DialogPrimitive.Overlay>
    {#snippet child({ props, open })}
      <div
        {@attach cssomStyle(props.style)}
        {...stripStyleProp(props)}
        data-slot="sheet-overlay"
        data-open={open ? "" : undefined}
        data-closed={!open ? "" : undefined}
        class="fixed inset-0 z-50 bg-overlay duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
      ></div>
    {/snippet}
  </DialogPrimitive.Overlay>
  <DialogPrimitive.Content
    bind:ref
    id={contentId}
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
        data-slot="sheet-content"
        data-open={open ? "" : undefined}
        data-closed={!open ? "" : undefined}
        class={cn(
          "fixed inset-y-0 left-0 z-50 flex h-full w-4/5 max-w-sm flex-col shadow-popup duration-200 outline-none data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-left-10 data-closed:animate-out data-closed:fade-out-0 data-closed:slide-out-to-left-10",
          className,
        )}
      >
        {@render children?.()}
      </div>
    {/snippet}
  </DialogPrimitive.Content>
</DialogPrimitive.Portal>
