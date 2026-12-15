<script lang="ts">
  import { Checkbox } from "./index"

  const {
    onCheckedChange,
  }: {
    onCheckedChange?: (checked: boolean) => void
  } = $props()

  let checked = $state(false)
</script>

<label>
  <Checkbox
    size="sm"
    {checked}
    onCheckedChange={(next: boolean) => {
      checked = next
      onCheckedChange?.(next)
    }}
  />
  Bilingual
</label>
