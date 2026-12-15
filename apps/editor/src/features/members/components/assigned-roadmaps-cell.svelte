<script lang="ts" module>
  import type { AssignedRoadmaps } from "../assigned-roadmaps"

  export interface AssignedRoadmapsCellProps {
    assigned: AssignedRoadmaps
    /** A member who leads none yet stands out, for a person who may assign them (D8). */
    cue?: boolean | undefined
    /** The member's name, which names the `Show all` toggle for assistive technology. */
    name: string
    /** All their roadmaps show, past the first three. */
    expanded: boolean
    onToggle: () => void
  }
</script>

<script lang="ts">
  import { Badge } from "@/components/ui/badge"
  import { Skeleton } from "@/components/ui/skeleton"
  import RoadmapLinkList from "@/features/roadmaps/components/roadmap-link-list.svelte"
  import { useWorkspaceLinks } from "@/features/roadmaps/navigation/workspace-links.svelte.ts"
  import { useTranslation } from "@/i18n"

  /**
   * The roadmaps a member leads, as links to each roadmap's page in title order, the first
   * three until `Show all` (`RoadmapLinkList`); or, in muted words, why there are none to
   * list (STY-169 D8, 1B1, 1B3, 1B7), as a tag to act on when `cue`. Passive only: nothing
   * here assigns.
   */
  const {
    assigned,
    cue = false,
    name,
    expanded,
    onToggle,
  }: AssignedRoadmapsCellProps = $props()

  const translation = useTranslation()
  const links = useWorkspaceLinks()
</script>

{#if assigned.kind === "loading"}
  <Skeleton aria-hidden="true" class="h-5 w-32 max-w-full" />
  <span class="sr-only">
    {translation.t("members.assignedRoadmaps.loading")}
  </span>
{:else if assigned.kind === "unknown"}
  <span class="text-muted-foreground">
    <span aria-hidden="true">—</span><span class="sr-only">
      {translation.t(`members.assignedRoadmaps.unknown.${assigned.why}`)}
    </span>
  </span>
{:else if assigned.kind === "roadmaps"}
  <RoadmapLinkList
    roadmaps={assigned.roadmaps}
    linkTo={links.current.roadmap}
    {expanded}
    {onToggle}
    toggleNames={{
      showAll: translation.t("members.assignedRoadmaps.showAllNamed", {
        total: assigned.roadmaps.length,
        name,
      }),
      showFewer: translation.t("members.assignedRoadmaps.showFewerNamed", {
        name,
      }),
    }}
  />
{:else if assigned.kind === "notLeading"}
  {#if cue}
    <Badge variant="warning">
      {translation.t("members.assignedRoadmaps.notLeading")}
    </Badge>
  {:else}
    <span class="text-muted-foreground">
      {translation.t("members.assignedRoadmaps.notLeading")}
    </span>
  {/if}
{:else}
  <span class="text-muted-foreground">
    {translation.t(`members.assignedRoadmaps.${assigned.kind}`)}
  </span>
{/if}
