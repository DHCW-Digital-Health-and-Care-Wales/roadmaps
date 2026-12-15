<script lang="ts">
  import RoadmapListItem from "../components/roadmap-list-item.svelte"
  import type { RoadmapItem } from "../lib/types"

  interface Props {
    item: RoadmapItem
  }

  const { item }: Props = $props()
  let open = $state(false)
</script>

<ul>
  <RoadmapListItem
    {item}
    {open}
    onToggle={() => {
      open = !open
    }}
  />
</ul>
