<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLButtonAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  import {
    buttonVariants,
    type ButtonSize,
    type ButtonVariant,
  } from "./button-variants"

  type ButtonProps = Omit<HTMLButtonAttributes, "class"> & {
    class?: string | undefined
    variant?: ButtonVariant
    size?: ButtonSize
    /** Keeps the button in the tab order while disabled (aria-disabled, ignoring activation). */
    focusableWhenDisabled?: boolean
    ref?: HTMLButtonElement | null
    children?: Snippet
  }

  let {
    class: className,
    variant = "default",
    size = "default",
    type = "button",
    disabled = false,
    focusableWhenDisabled = false,
    ref = $bindable(null),
    children,
    onclick,
    onkeydown,
    onpointerdown,
    onpointerup,
    "aria-disabled": ariaDisabled,
    ...restProps
  }: ButtonProps = $props()

  const isDisabled = $derived(Boolean(disabled))
  const softDisabled = $derived(isDisabled && focusableWhenDisabled)
  const nativeDisabled = $derived(isDisabled && !focusableWhenDisabled)

  function handleClick(
    event: MouseEvent & { currentTarget: EventTarget & HTMLButtonElement },
  ) {
    if (isDisabled) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    onclick?.(event)
  }

  function handleKeyDown(
    event: KeyboardEvent & { currentTarget: EventTarget & HTMLButtonElement },
  ) {
    if (isDisabled) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault()
        event.stopPropagation()
      }
      return
    }
    onkeydown?.(event)
  }

  function handlePointerDown(
    event: PointerEvent & { currentTarget: EventTarget & HTMLButtonElement },
  ) {
    if (isDisabled) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    onpointerdown?.(event)
  }

  function handlePointerUp(
    event: PointerEvent & { currentTarget: EventTarget & HTMLButtonElement },
  ) {
    if (isDisabled) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    onpointerup?.(event)
  }
</script>

<button
  bind:this={ref}
  data-slot="button"
  {...restProps}
  {type}
  disabled={nativeDisabled || undefined}
  aria-disabled={softDisabled
    ? "true"
    : focusableWhenDisabled
      ? "false"
      : ariaDisabled}
  data-disabled={isDisabled ? "" : undefined}
  class={cn(buttonVariants({ variant, size }), className)}
  onclick={handleClick}
  onkeydown={handleKeyDown}
  onpointerdown={handlePointerDown}
  onpointerup={handlePointerUp}
>
  {@render children?.()}
</button>
