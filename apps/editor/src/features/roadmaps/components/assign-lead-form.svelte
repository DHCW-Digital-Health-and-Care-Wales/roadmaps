<script lang="ts">
  import { Button } from "@/components/ui/button"
  import {
    NativeSelect,
    NativeSelectOption,
  } from "@/components/ui/native-select"
  import type { Lead } from "@/domain/assignments/roadmap-assignments"
  import { useTranslation } from "@/i18n"

  import FormField, { type FormFieldControl } from "./form-field.svelte"

  interface AssignLeadFormProps {
    manageAll: boolean
    candidates: readonly Lead[]
    /** No member may be assigned at all, rather than all already are. */
    noneEligible: boolean
    chosen: string
    busy: boolean
    onChoose: (personId: string) => void
    onAssign: (from: HTMLElement | null) => void
  }

  /**
   * Choosing a member to assign, or to add as a co-lead, from those who may be and aren't
   * yet: always from a neutral first choice, so nothing is assigned unchosen (D10). With
   * no one to choose, says why instead.
   */
  const {
    manageAll,
    candidates,
    noneEligible,
    chosen,
    busy,
    onChoose,
    onAssign,
  }: AssignLeadFormProps = $props()

  const translation = useTranslation()
  const label = $derived(
    translation.t(
      manageAll
        ? "roadmaps.assignedLeads.panel.assignLabel"
        : "roadmaps.assignedLeads.panel.addCoLeadLabel",
    ),
  )
</script>

<section class="flex flex-col gap-2 border-t pt-4">
  {#if candidates.length === 0}
    <h3 class="font-bold">{label}</h3>
    <p>
      {translation.t(
        noneEligible
          ? "roadmaps.assignedLeads.panel.noCandidates"
          : "roadmaps.assignedLeads.panel.allAssigned",
      )}
    </p>
  {:else}
    <form
      novalidate
      class="flex flex-wrap items-end gap-3"
      onsubmit={(event: SubmitEvent) => {
        event.preventDefault()
        onAssign(event.submitter)
      }}
    >
      <FormField
        id="assign-lead"
        {label}
        hint={translation.t("roadmaps.assignedLeads.panel.eligible")}
      >
        {#snippet children(control: FormFieldControl)}
          <NativeSelect
            {...control}
            value={chosen}
            disabled={busy}
            onchange={(
              event: Event & { currentTarget: EventTarget & HTMLSelectElement },
            ) => {
              onChoose(event.currentTarget.value)
            }}
          >
            <NativeSelectOption
              value=""
              text={translation.t("roadmaps.assignedLeads.panel.choose")}
            />
            {#each candidates as member (member.personId)}
              <NativeSelectOption
                value={member.personId}
                text={member.displayName}
              />
            {/each}
          </NativeSelect>
        {/snippet}
      </FormField>
      <!-- Keeps focus while the change is made and once the choice resets after it. -->
      <Button
        type="submit"
        variant="secondary"
        disabled={busy || chosen === ""}
        focusableWhenDisabled
        aria-busy={busy}
      >
        {translation.t(
          manageAll
            ? "roadmaps.assignedLeads.panel.assign"
            : "roadmaps.assignedLeads.panel.addCoLead",
        )}
      </Button>
    </form>
  {/if}
</section>
