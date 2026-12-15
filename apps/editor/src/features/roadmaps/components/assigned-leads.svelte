<script lang="ts">
  import { Users } from "@lucide/svelte"

  import { Skeleton } from "@/components/ui/skeleton"
  import type { Lead } from "@/domain/assignments/roadmap-assignments"
  import type { Roadmap } from "@/domain/roadmap/roadmap"
  import { Trans, useTranslation } from "@/i18n"
  import { formatNameList } from "@/i18n/format-name-list"

  import type { RoadmapLeads } from "../hooks/use-roadmap-leads.svelte.ts"
  import { leadNames } from "../lead-names"
  import RoadmapsErrorState from "./roadmaps-error-state.svelte"

  /** The most leads named on the page; the rest are counted (STY-168 D9). */
  const NAMED_LEADS = { max: 3 }

  interface AssignedLeadsProps {
    /** The roadmap as read, with what the member may do with it (STY-139). */
    roadmap: Roadmap
    leads: RoadmapLeads
  }

  /**
   * Under a roadmap's facts, who may edit it, apart from its public product lead (STY-180
   * S1, STY-168 D4, D9). To a member who may change the roadmap, its assigned leads, the
   * reader marked; to one who may not, a quiet line saying so, naming its leads and whom
   * to ask for access, as they may ask: a member who could lead it may ask its leads, a
   * Viewer only an admin. While the leads are read, a skeleton; a failed read is a
   * compact alert with Retry, and claims no leads. With no leads held and none being read
   * (a failed read, a session expired before the first, or Sheets mode, with none to
   * read), a member who may not change the roadmap reads the general line (STY-139 S3).
   */
  const { roadmap, leads }: AssignedLeadsProps = $props()

  const translation = useTranslation()

  function viewOnlyKeyOf(
    assigned: readonly Lead[],
    mayLead: boolean,
  ): "none" | "viewer" | "oneLead" | "leads" {
    if (assigned.length === 0) return "none"
    if (!mayLead) return "viewer"
    return assigned.length === 1 ? "oneLead" : "leads"
  }
</script>

{#snippet strong(text: string)}
  <strong class="font-bold text-foreground">{text}</strong>
{/snippet}

{#snippet generalReadOnly()}
  {#if !roadmap.canEdit}
    <p class="text-body-xs text-muted-foreground">
      {translation.t("roadmaps.readOnly")}
    </p>
  {/if}
{/snippet}

{#if !leads.available}
  {@render generalReadOnly()}
{:else}
  <div
    role="group"
    aria-label={translation.t("roadmaps.assignedLeads.group")}
    class="flex flex-col gap-3"
  >
    {#if leads.problem}
      <RoadmapsErrorState
        variant="alert"
        subject="assignments"
        error={leads.problem}
        onRetry={() => {
          leads.refetch()
        }}
        retrying={leads.fetching}
      />
    {/if}
    {#if leads.loading}
      <div role="status">
        <span class="sr-only">{translation.t("common.loading")}</span><Skeleton
          aria-hidden="true"
          class="h-4 w-72 max-w-full"
        />
      </div>
    {:else if leads.leads === undefined}
      {@render generalReadOnly()}
    {:else}
      {@const currentLeads = leads.leads}
      <p class="flex items-start gap-2 text-body-xs text-muted-foreground">
        <Users aria-hidden="true" class="mt-0.5 size-4 shrink-0" /><span
          class="wrap-anywhere"
        >
          {#if roadmap.canEdit}
            <span class="font-bold text-foreground">
              {translation.t("roadmaps.assignedLeads.label")}
            </span>
            {leadNames(
              currentLeads,
              leads.personId,
              translation.t,
              NAMED_LEADS,
            )}
          {:else}
            {@const key = viewOnlyKeyOf(currentLeads, leads.mayLead)}
            {@const names = formatNameList(
              currentLeads.map((lead) => lead.displayName),
              translation.t,
              NAMED_LEADS,
            )}
            <Trans
              i18nKey={`roadmaps.assignedLeads.viewOnly.${key}`}
              values={{ names }}
              {strong}
            />
          {/if}
        </span>
      </p>
    {/if}
  </div>
{/if}
