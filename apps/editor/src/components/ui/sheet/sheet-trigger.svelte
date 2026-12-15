<script lang="ts">
  import { Dialog as DialogPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  import type { SheetHandle } from "./sheet-handle.svelte"

  type SheetTriggerProps = Omit<DialogPrimitive.TriggerProps, "class"> & {
    handle?: SheetHandle | undefined
    class?: string | undefined
  }

  let {
    handle,
    class: className,
    disabled = false,
    ref = $bindable(null),
    child,
    children,
    onclick,
    ...restProps
  }: SheetTriggerProps = $props()

  function handleDetachedClick(
    event: MouseEvent & { currentTarget: EventTarget & HTMLButtonElement },
  ) {
    if (disabled || !handle) return
    if (event.button > 0) return
    const doc = event.currentTarget.ownerDocument
    if (!doc.activeElement || doc.activeElement === doc.body) {
      event.currentTarget.focus({ preventScroll: true })
    }
    handle.open(event.currentTarget)
    onclick?.(event)
  }

  const detachedProps = $derived(
    handle
      ? {
          ...restProps,
          "data-slot": "sheet-trigger",
          "aria-haspopup": "dialog" as const,
          "aria-expanded": handle.isOpen
            ? ("true" as const)
            : ("false" as const),
          "aria-controls": handle.contentId,
          "data-state": handle.isOpen ? "open" : "closed",
          disabled: disabled ? true : undefined,
          class: cn(className),
          onclick: handleDetachedClick,
        }
      : undefined,
  )
</script>

{#if detachedProps}
  {#if child}
    {@render child({ props: detachedProps })}
  {:else}
    <button bind:this={ref} type="button" {...detachedProps}>
      {@render children?.()}
    </button>
  {/if}
{:else if child}
  <DialogPrimitive.Trigger
    bind:ref
    data-slot="sheet-trigger"
    {disabled}
    class={cn(className)}
    {child}
    {onclick}
    {...restProps}
  />
{:else}
  <DialogPrimitive.Trigger
    bind:ref
    data-slot="sheet-trigger"
    {disabled}
    class={cn(className)}
    {onclick}
    {...restProps}
  >
    {@render children?.()}
  </DialogPrimitive.Trigger>
{/if}
