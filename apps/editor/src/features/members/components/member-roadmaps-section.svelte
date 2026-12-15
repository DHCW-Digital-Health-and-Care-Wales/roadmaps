<script lang="ts" module>
  import type { Snippet } from "svelte"

  import type { RoadmapAccess } from "../assignment-draft"
  import type { MemberRoadmaps } from "../use-member-roadmaps.svelte.ts"

  export interface MemberRoadmapsSectionProps {
    memberRoadmaps: MemberRoadmaps
    offers: RoadmapAccess | undefined
    /** The member's name, or `null` for the signed-in person's own. */
    name: string | null
    checklist?: Snippet | undefined
  }
</script>

<script lang="ts">
  import { Skeleton } from "@/components/ui/skeleton"
  import { useTranslation } from "@/i18n"

  import ListLoadError from "./list-load-error.svelte"

  /**
   * The roadmaps a member leads in `Manage member`, to a person who may assign them
   * (STY-169 D9–D11): loading; the checklist; or, for a role that leads none, why. A read
   * that failed says so with a way to try again, above whatever was read before, so a
   * checklist from an earlier read stays as the Admin left it (role changes still save).
   */
  const {
    memberRoadmaps,
    offers,
    name,
    checklist,
  }: MemberRoadmapsSectionProps = $props()

  const translation = useTranslation()
  const headingId = $props.id()
</script>

{#if offers === "checklist"}
  {#if memberRoadmaps.problem}
    <ListLoadError
      title={translation.t("members.assignedRoadmaps.loadFailed")}
      retry={memberRoadmaps.retry}
      busy={memberRoadmaps.fetching}
    />
  {/if}
  {@render checklist?.()}
{:else}
  <section aria-labelledby={headingId} class="flex flex-col gap-2">
    <h3 id={headingId} class="font-bold">
      {translation.t("members.columns.assignedRoadmaps")}
    </h3>
    {#if memberRoadmaps.problem}
      <ListLoadError
        title={translation.t("members.assignedRoadmaps.loadFailed")}
        retry={memberRoadmaps.retry}
        busy={memberRoadmaps.fetching}
      />
    {/if}
    {#if offers === undefined}
      {#if !memberRoadmaps.problem}
        <div role="status">
          <span class="sr-only">
            {translation.t("members.assignedRoadmaps.loading")}
          </span>
          <Skeleton aria-hidden="true" class="h-24 w-full" />
        </div>
      {/if}
    {:else}
      <p class="text-body-xs text-muted-foreground">
        {offers === "viewer"
          ? name === null
            ? translation.t("members.manage.roadmaps.viewerSelf")
            : translation.t("members.manage.roadmaps.viewer", { name })
          : translation.t(`members.manage.roadmaps.${offers}`)}
      </p>
    {/if}
  </section>
{/if}
