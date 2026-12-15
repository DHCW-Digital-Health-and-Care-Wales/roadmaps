<script lang="ts">
  import type { Roadmap } from "@/domain/roadmap/roadmap"

  import RoadmapLinkList from "../components/roadmap-link-list.svelte"
  import type { WorkspaceLinks } from "../navigation/workspace-links.svelte.ts"

  interface Props {
    roadmaps: readonly Roadmap[]
    linkTo: WorkspaceLinks["roadmap"]
    toggleNames: { showAll: string; showFewer: string }
  }

  const { roadmaps, linkTo, toggleNames }: Props = $props()
  let expanded = $state(false)
</script>

<RoadmapLinkList
  {roadmaps}
  {linkTo}
  {expanded}
  onToggle={() => {
    expanded = !expanded
  }}
  {toggleNames}
/>
