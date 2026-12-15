<script lang="ts" module>
  import type { Family } from "@/domain/roadmap/family"

  import type { FamilyNotice } from "./family-notice"

  export interface AddFamilyFormProps {
    /** The family list as cached, which a new name must not match (S6). */
    families: readonly Family[]
    /** Whether saving is available: only with a usable family list (S7). */
    available: boolean
    onAdded: (notice: FamilyNotice) => void
    onCancel: () => void
  }
</script>

<script lang="ts">
  import type { FamilyInput } from "@/domain/roadmap/family-changes"
  import { useTranslation } from "@/i18n"
  import { toAppError, type AppError } from "@/lib/errors"

  import { useAddFamily } from "../hooks/use-family-changes.svelte.ts"
  import FamilyForm from "./family-form.svelte"
  import FamilyWriteFailed from "./family-write-failed.svelte"
  import { useFamilyInputCheck } from "./use-family-input-check.svelte.ts"

  const EMPTY: FamilyInput = { name: "", colour: "" }

  /** Adds a family with its name and colour and no Welsh name (S2). */
  const { families, available, onAdded, onCancel }: AddFamilyFormProps =
    $props()

  const translation = useTranslation()
  const titleId = $props.id()
  const add = useAddFamily()
  const inputCheck = useFamilyInputCheck(() => families)

  let values = $state<FamilyInput>(EMPTY)
  let error = $state<AppError | null>(null)

  function submit() {
    const input = inputCheck.check(values)
    if (input === null) return
    error = null
    add.mutate(input, {
      onSuccess: (outcome) => {
        if (outcome.status === "saved") {
          onAdded({ kind: "added", name: outcome.family.name.en })
        } else if (outcome.status === "unconfirmed") {
          // The app is held, saying the family may have been added (DEF-015).
          onCancel()
        } else {
          inputCheck.refuse({ name: "taken" })
        }
      },
      onError: (cause) => {
        error = toAppError(cause)
      },
    })
  }
</script>

<div class="flex flex-col gap-4 border bg-card p-4">
  <h3 id={titleId} class="text-heading-s">
    {translation.t("roadmaps.families.add")}
  </h3>
  {#if error}
    <FamilyWriteFailed
      action="add"
      {error}
      onDismiss={() => {
        error = null
      }}
    />
  {/if}
  <FamilyForm
    labelledBy={titleId}
    {values}
    problems={inputCheck.problems}
    focusRequest={inputCheck.focusRequest}
    submitLabel={translation.t("roadmaps.families.form.add")}
    busy={add.isPending}
    {available}
    onChange={(next: FamilyInput) => {
      values = next
    }}
    onSubmit={submit}
    {onCancel}
  />
</div>
