<script lang="ts">
  import FilterChip from "../components/filter-chip.svelte"
  import FilterStrip from "../components/filter-strip.svelte"
  import type { Organisation } from "../lib/types"

  interface Props {
    org: Organisation
  }

  const { org }: Props = $props()
</script>

<FilterChip {org} />
<FilterStrip {org} />
