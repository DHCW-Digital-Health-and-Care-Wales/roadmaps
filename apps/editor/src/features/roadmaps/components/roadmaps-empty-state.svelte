<script lang="ts">
  import { FolderOpen } from "@lucide/svelte"
  import type { Snippet } from "svelte"

  import { useTranslation } from "@/i18n"

  import StatusPanel from "./status-panel.svelte"

  interface RoadmapsEmptyStateProps {
    /** What starts a first roadmap: "Add a roadmap" (STY-041 S1). */
    action?: Snippet | undefined
  }

  /** Shown when the list loaded but the data source lists no roadmaps. */
  const { action }: RoadmapsEmptyStateProps = $props()

  const translation = useTranslation()
</script>

{#snippet emptyIcon()}
  <FolderOpen />
{/snippet}

<StatusPanel
  icon={emptyIcon}
  title={translation.t("roadmaps.empty.title")}
  description={translation.t("roadmaps.empty.description")}
  {action}
/>
