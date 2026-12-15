<script lang="ts">
  import type { Snippet } from "svelte"

  import { page } from "$app/state"
  import { setRoadmapScope } from "@/features/roadmaps/roadmap-scope.svelte.ts"

  interface Props {
    children: Snippet
  }

  const { children }: Props = $props()

  setRoadmapScope(() => page.params.tenantSlug ?? null)
</script>

{@render children()}
