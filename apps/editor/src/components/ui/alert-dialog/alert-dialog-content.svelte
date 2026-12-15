<script lang="ts">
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
