<script lang="ts" module>
  import type { FamilyConflict } from "@/domain/roadmap/family-changes"

  export interface FamilyConflictReviewProps {
    ref?: HTMLDivElement | null | undefined
    conflicts: readonly FamilyConflict[]
    onKeepMine: (conflict: FamilyConflict) => void
    onUseTheirs: (conflict: FamilyConflict) => void
  }
</script>

<script lang="ts">
  import { TriangleAlert } from "@lucide/svelte"

  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"

  import WrittenText from "../components/written-text.svelte"

  /**
   * A change someone else's stopped (S5): each field they changed beside the Product
   * Lead's, to keep or give up one by one, as a roadmap's conflicts are shown (STY-026).
   * Nothing was written.
   */
  let {
    ref = $bindable(null),
    conflicts,
    onKeepMine,
    onUseTheirs,
  }: FamilyConflictReviewProps = $props()

  const translation = useTranslation()
</script>

{#snippet conflictValue(
  label: string,
  field: FamilyConflict["field"],
  value: string,
)}
  <div class="flex flex-col gap-1 border border-border bg-card p-3">
    <dt class="font-bold">{label}</dt>
    <dd class="wrap-break-word">
      {#if field === "name"}
        <WrittenText written="en" text={value} />
      {:else}
        {value}
      {/if}
    </dd>
  </div>
{/snippet}

<DismissibleNotice
  bind:ref
  tabindex={-1}
  role="alert"
  variant="warning"
  Icon={TriangleAlert}
  title={translation.t("roadmaps.families.refused.title")}
  class="max-w-2xl outline-none focus-visible:focus-ring"
>
  <p>{translation.t("roadmaps.families.refused.description")}</p>
  <ul class="mb-4 flex flex-col gap-4">
    {#each conflicts as conflict (conflict.field)}
      {@const fieldLabel = translation.t(
        `roadmaps.families.form.${conflict.field}`,
      )}
      <li class="flex flex-col gap-3 border-t border-border pt-4">
        <p class="font-bold">{fieldLabel}</p>
        <dl class="grid gap-3 sm:grid-cols-2">
          {@render conflictValue(
            translation.t("roadmaps.families.refused.yours"),
            conflict.field,
            conflict.pending,
          )}
          {@render conflictValue(
            translation.t("roadmaps.families.refused.theirs"),
            conflict.field,
            conflict.current,
          )}
        </dl>
        <div class="flex flex-wrap gap-3">
          <Button
            size="sm"
            onclick={() => {
              onKeepMine(conflict)
            }}
          >
            {translation.t("roadmaps.families.refused.keepMine")}
            <span class="sr-only">{fieldLabel}</span>
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onclick={() => {
              onUseTheirs(conflict)
            }}
          >
            {translation.t("roadmaps.families.refused.useTheirs")}
            <span class="sr-only">{fieldLabel}</span>
          </Button>
        </div>
      </li>
    {/each}
  </ul>
</DismissibleNotice>
