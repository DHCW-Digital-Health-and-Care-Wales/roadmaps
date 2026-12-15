<script lang="ts">
  import { DropdownMenu as DropdownMenuPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  type DropdownMenuRadioGroupProps = Omit<
    DropdownMenuPrimitive.RadioGroupProps,
    "class" | "value" | "onValueChange"
  > & {
    class?: string | undefined
    value?: string | undefined
    onValueChange?: ((value: string) => void) | undefined
  }

  let {
    class: className,
    value = $bindable<string | undefined>(undefined),
    onValueChange,
    ref = $bindable(null),
    ...restProps
  }: DropdownMenuRadioGroupProps = $props()

  let uncontrolledValue = $state("")
</script>

<DropdownMenuPrimitive.RadioGroup
  bind:ref
  bind:value={
    () => value ?? uncontrolledValue,
    (next) => {
      if (value === undefined) {
        uncontrolledValue = next
      } else if (!onValueChange) {
        value = next
      }
      onValueChange?.(next)
    }
  }
  data-slot="dropdown-menu-radio-group"
  class={cn(className)}
  {...restProps}
/>
