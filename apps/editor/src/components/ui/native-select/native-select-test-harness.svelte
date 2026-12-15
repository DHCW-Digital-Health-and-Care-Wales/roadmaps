<script lang="ts">
  import { NativeSelect, NativeSelectOption } from "./index"

  const {
    initialValue = "viewer",
    disabled = false,
    onValue,
  }: {
    initialValue?: string
    disabled?: boolean
    onValue?: (value: string) => void
  } = $props()

  let value = $derived(initialValue)
</script>

<NativeSelect
  aria-label="Role"
  bind:value
  {disabled}
  onchange={() => {
    onValue?.(value)
  }}
>
  <NativeSelectOption value="viewer" text="Viewer" />
  <NativeSelectOption value="lead" text="Product lead" />
  <NativeSelectOption value="admin" text="Admin" />
</NativeSelect>
