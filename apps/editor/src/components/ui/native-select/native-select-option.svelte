<script lang="ts">
  import type { HTMLOptionAttributes } from "svelte/elements"

  type NativeSelectOptionProps = Omit<HTMLOptionAttributes, "children"> & {
    /** Plain option text: HTML `<option>` is text-only and avoids snippet comment anchors. */
    text: string
  }

  const { text, ...restProps }: NativeSelectOptionProps = $props()
</script>

<option data-slot="native-select-option" {...restProps}>{text}</option>
