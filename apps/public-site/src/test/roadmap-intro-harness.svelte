<script lang="ts">
  import RoadmapIntro from "../components/roadmap-intro.svelte"
  import type { OrgFilter, RoadmapMeta } from "../lib/types"

  interface Props {
    meta: RoadmapMeta
    filter: OrgFilter
  }

  const { meta, filter }: Props = $props()
</script>

<RoadmapIntro {meta} {filter}>
  {#snippet controls()}
    <button type="button">Filter</button>
  {/snippet}
  <p>Banner</p>
</RoadmapIntro>
