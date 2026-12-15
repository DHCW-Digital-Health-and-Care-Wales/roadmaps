<script lang="ts">
  import type { Roadmap } from "@/domain/roadmap/roadmap"

  import RoadmapFacts from "./roadmap-facts.svelte"

  const { roadmap, listLabel }: { roadmap: Roadmap; listLabel: string } =
    $props()
</script>

<ul aria-label={listLabel}>
  <RoadmapFacts {roadmap} />
</ul>
