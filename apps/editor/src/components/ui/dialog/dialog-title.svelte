<script lang="ts">
  import { Dialog as DialogPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  import { getDialogHeaderTitleContext } from "./dialog-context"

  const uid = $props.id()

  type DialogTitleProps = Omit<
    DialogPrimitive.TitleProps,
    "class" | "child" | "id"
  > & {
    id?: string | undefined
    class?: string | undefined
  }

  let {
    class: className,
    id,
    ref = $bindable(null),
    children,
    ...restProps
  }: DialogTitleProps = $props()

  const titleId = $derived(id ?? uid)
  const setHeaderTitleId = getDialogHeaderTitleContext()

  $effect.pre(() => {
    setHeaderTitleId?.(titleId)
    return () => {
      setHeaderTitleId?.(undefined)
    }
  })
</script>

<DialogPrimitive.Title
  bind:ref
  id={titleId}
  data-slot="dialog-title"
  {...restProps}
>
  {#snippet child({ props })}
    {@const headingProps = {
      ...props,
      role: undefined,
      "aria-level": undefined,
    }}
    <h2
      {...headingProps}
      class={cn("pe-10 text-heading-m text-pretty", className)}
    >
      {@render children?.()}
    </h2>
  {/snippet}
</DialogPrimitive.Title>
