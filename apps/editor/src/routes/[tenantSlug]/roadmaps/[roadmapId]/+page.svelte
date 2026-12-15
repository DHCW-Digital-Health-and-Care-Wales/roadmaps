<script lang="ts">
  import { page } from "$app/state"
  import RoadmapDetailPage from "@/features/roadmaps/pages/roadmap-detail-page.svelte"
</script>

<RoadmapDetailPage roadmapId={page.params.roadmapId} />
