<script lang="ts" module>
  import type { Family } from "@/domain/roadmap/family"
  import type { Roadmap } from "@/domain/roadmap/roadmap"

  export interface FamiliesSectionProps {
    /** `null` without a usable family list (S7). */
    families: readonly Family[] | null
    roadmaps: readonly Roadmap[]
  }
</script>

<script lang="ts">
  import { Plus, TriangleAlert } from "@lucide/svelte"

  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import { Button } from "@/components/ui/button"
  import { familyMembers } from "@/domain/roadmap/family-changes"
  import { useTenantPermission } from "@/features/auth/use-tenant-permission.svelte.ts"
  import { useTranslation } from "@/i18n"

  import { useFamilyWriting } from "../hooks/use-family-changes.svelte.ts"
  import { useRoadmapScope } from "../roadmap-scope.svelte.ts"
  import AddFamilyForm from "./add-family-form.svelte"
  import ChangeFamilyForm from "./change-family-form.svelte"
  import FamilyEntry from "./family-entry.svelte"
  import type { FamilyNotice } from "./family-notice"
  import FamilyOutcomeNotice from "./family-outcome-notice.svelte"

  const ADD_ID = "families-add"

  /**
   * Which form is open, one at a time, with the list as it was when it opened, so a
   * refresh that drops the family or the list never unmounts a form mid-write.
   */
  type Editing =
    | { kind: "add"; families: readonly Family[] }
    | { kind: "change"; family: Family; families: readonly Family[] }
    | null

  function changeId(family: Family): string {
    return `family-change-${family.id}`
  }

  /**
   * The families (S1), each with Change, then Add, one form open at a time; without a
   * usable list, a note that they can't be changed (S7). Focus returns to the control a
   * form opened from, or moves to the notice of what it did. A member whose role may not
   * edit the lists sees them read-only, with a note of who can (STY-133 S2); a form already
   * open when a session check finds the role lost stays open, with what was typed, and
   * focus returns to the heading as it closes.
   */
  const { families, roadmaps }: FamiliesSectionProps = $props()

  const translation = useTranslation()
  const scope = useRoadmapScope()
  const mayEdit = useTenantPermission(() => scope.current, "lists:edit")
  const writing = useFamilyWriting()

  let editing = $state<Editing>(null)
  let notice = $state<FamilyNotice | null>(null)
  // A request to move focus once a form closes: to a control by id, or to the notice.
  let focusRequest = $state<{ id: string } | null>(null)
  let noticeEl = $state<HTMLDivElement | null>(null)
  let headingEl: HTMLHeadingElement | null = null

  // No new form while a write is under way, or without a usable list (S7).
  const locked = $derived(writing.current || families === null)
  const listed = $derived(families ?? editing?.families ?? null)
  const shown = $derived.by(() => {
    if (listed === null) return null
    const changing = editing?.kind === "change" ? editing.family : null
    if (changing !== null && !listed.some(({ id }) => id === changing.id)) {
      return [...listed, changing]
    }
    return listed
  })

  $effect(() => {
    const request = focusRequest
    if (request === null) return
    if (request.id === "notice") {
      noticeEl?.focus()
      return
    }
    // The heading, once the control is gone with the role that offered it.
    const target = document.getElementById(request.id) ?? headingEl
    target?.focus()
  })

  function open(next: NonNullable<Editing>) {
    if (locked) return
    notice = null
    editing = next
  }

  function close(done: FamilyNotice | null, returnTo: string) {
    editing = null
    notice = done
    focusRequest = { id: done ? "notice" : returnTo }
  }
</script>

<section aria-labelledby="families-heading" class="flex flex-col gap-4">
  <div class="flex flex-col gap-1.5">
    <h2
      id="families-heading"
      bind:this={headingEl}
      tabindex="-1"
      class="text-heading-l outline-none focus-visible:focus-ring"
    >
      {translation.t("roadmaps.families.heading")}
    </h2>
    {#if !mayEdit.current}
      <p class="text-muted-foreground">
        {translation.t("roadmaps.families.readOnly")}
      </p>
    {/if}
  </div>
  {#if notice}
    <FamilyOutcomeNotice
      bind:ref={noticeEl}
      {notice}
      onDismiss={() => {
        notice = null
      }}
    />
  {/if}
  {#if families === null}
    <DismissibleNotice
      role="note"
      variant="warning"
      Icon={TriangleAlert}
      title={translation.t("roadmaps.families.unavailable.title")}
      class="max-w-2xl"
    >
      <p>{translation.t("roadmaps.families.unavailable.description")}</p>
    </DismissibleNotice>
  {/if}
  {#if shown !== null}
    <ul class="flex flex-col gap-4">
      {#each shown as family (family.id)}
        <li class="border bg-card p-4 text-card-foreground">
          {#if editing?.kind === "change" && editing.family.id === family.id}
            <ChangeFamilyForm
              family={editing.family}
              families={shown}
              {roadmaps}
              available={families !== null}
              onDone={(done: FamilyNotice | null) => {
                close(done, changeId(family))
              }}
            />
          {:else}
            <FamilyEntry
              {family}
              roadmaps={familyMembers(roadmaps, family.id)}
              change={mayEdit.current
                ? {
                    id: changeId(family),
                    disabled: locked,
                    onClick: () => {
                      open({ kind: "change", family, families: shown })
                    },
                  }
                : null}
            />
          {/if}
        </li>
      {/each}
    </ul>
    {#if editing?.kind === "add"}
      <AddFamilyForm
        families={shown}
        available={families !== null}
        onAdded={(done: FamilyNotice) => {
          close(done, ADD_ID)
        }}
        onCancel={() => {
          close(null, ADD_ID)
        }}
      />
    {:else if mayEdit.current}
      <div>
        <Button
          id={ADD_ID}
          variant="secondary"
          disabled={locked}
          onclick={() => {
            open({ kind: "add", families: shown })
          }}
        >
          <Plus data-icon="inline-start" aria-hidden="true" />
          {translation.t("roadmaps.families.add")}
        </Button>
      </div>
    {/if}
  {/if}
</section>
