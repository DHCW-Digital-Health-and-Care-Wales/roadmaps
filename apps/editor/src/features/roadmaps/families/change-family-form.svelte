<script lang="ts" module>
  import type { Family } from "@/domain/roadmap/family"
  import type { Roadmap } from "@/domain/roadmap/roadmap"

  import type { FamilyNotice } from "./family-notice"

  export interface ChangeFamilyFormProps {
    /** The family as cached when the form opened: the base each change is checked against. */
    family: Family
    /** The family list as cached, which a new name must not match (S6). */
    families: readonly Family[]
    /** The roadmaps as cached, which the confirmation names (S3). */
    roadmaps: readonly Roadmap[]
    /** Whether saving is available: only with a usable family list (S7). */
    available: boolean
    onDone: (notice: FamilyNotice | null) => void
  }
</script>

<script lang="ts">
  import { untrack } from "svelte"

  import {
    changedFamilyFields,
    familyMembers,
    type FamilyConflict,
    type FamilyInput,
  } from "@/domain/roadmap/family-changes"
  import { Trans, useTranslation } from "@/i18n"
  import { toAppError, type AppError } from "@/lib/errors"

  import ContentText from "../components/content-text.svelte"
  import { useChangeFamily } from "../hooks/use-family-changes.svelte.ts"
  import FamilyChangeDialog from "./family-change-dialog.svelte"
  import FamilyConflictReview from "./family-conflict-review.svelte"
  import FamilyForm from "./family-form.svelte"
  import FamilyWriteFailed from "./family-write-failed.svelte"
  import { useFamilyInputCheck } from "./use-family-input-check.svelte.ts"

  interface Confirming {
    members: readonly Roadmap[]
    /** Whether a write found these roadmaps, not those confirmed (S8). */
    changed: boolean
  }

  function inputOf(family: Family): FamilyInput {
    return { name: family.name.en, colour: family.colour }
  }

  /**
   * Renames or recolours a family (S3–S9). A change to a family with roadmaps is confirmed
   * first, naming them; a refusal shows each conflict to decide (S5); a changed set of
   * roadmaps asks again (S8). Nothing changed closes the form.
   */
  const {
    family,
    families,
    roadmaps,
    available,
    onDone,
  }: ChangeFamilyFormProps = $props()

  const translation = useTranslation()
  const titleId = $props.id()
  const change = useChangeFamily()
  const inputCheck = useFamilyInputCheck(
    () => families,
    () => family.id,
  )

  let base = $state<Family>(untrack(() => family))
  let values = $state<FamilyInput>(untrack(() => inputOf(family)))
  let conflicts = $state<readonly FamilyConflict[]>([])
  let confirming = $state<Confirming | null>(null)
  let error = $state<AppError | null>(null)
  // Open from the confirmation's opening until it has finished closing: focus moves to
  // what a write found only then, or the dialog would take it back.
  let dialogShown = $state(false)
  let reviewRequest = $state<object | null>(null)
  let reviewEl = $state<HTMLDivElement | null>(null)

  $effect(() => {
    if (reviewRequest !== null && !dialogShown) {
      reviewEl?.focus()
    }
  })

  function confirm(next: Confirming) {
    confirming = next
    dialogShown = true
    inputCheck.clearFocusRequest()
    reviewRequest = null
  }

  /** The checked input's fields that differ from the base, or `null` when it has a problem. */
  function checkedChanges(): Partial<FamilyInput> | null {
    const input = inputCheck.check(values)
    return input === null ? null : changedFamilyFields(base, values, input)
  }

  function write(members: readonly Roadmap[]) {
    const changes = checkedChanges()
    if (changes === null) {
      confirming = null
      return
    }
    error = null
    change.mutate(
      { family: base, changes, members: members.map(({ id }) => id) },
      {
        onSuccess: (outcome) => {
          switch (outcome.status) {
            case "saved":
              onDone({
                kind: members.some(({ published }) => published)
                  ? "changedPublic"
                  : "changed",
                name: outcome.family.name.en,
              })
              return
            case "family-not-found":
              onDone({ kind: "gone" })
              return
            case "members-changed":
              confirm({ members: outcome.members, changed: true })
              return
            case "name-taken":
              confirming = null
              inputCheck.refuse({ name: "taken" })
              return
            case "refused":
              confirming = null
              conflicts = outcome.conflicts
              reviewRequest = {}
              return
            case "unconfirmed":
              // The app is held, saying the family may have been saved (DEF-015).
              confirming = null
              onDone(null)
              return
          }
        },
        onError: (cause) => {
          confirming = null
          error = toAppError(cause)
        },
      },
    )
  }

  function submit() {
    const changes = checkedChanges()
    if (changes === null) return
    if (changes.name === undefined && changes.colour === undefined) {
      onDone(null)
      return
    }
    const members = familyMembers(roadmaps, family.id)
    if (members.length > 0) confirm({ members, changed: false })
    else write([])
  }

  function decide(conflict: FamilyConflict, keep: "mine" | "theirs") {
    base =
      conflict.field === "name"
        ? { ...base, name: { ...base.name, en: conflict.current } }
        : { ...base, colour: conflict.current }
    if (keep === "theirs") {
      values = { ...values, [conflict.field]: conflict.current }
    }
    conflicts = conflicts.filter(({ field }) => field !== conflict.field)
  }
</script>

<div class="flex flex-col gap-4">
  <h3 id={titleId} class="text-heading-s">
    <Trans i18nKey="roadmaps.families.form.changeTitle">
      {#snippet name()}
        <ContentText value={family.name} />
      {/snippet}
    </Trans>
  </h3>
  {#if conflicts.length > 0}
    <FamilyConflictReview
      bind:ref={reviewEl}
      {conflicts}
      onKeepMine={(conflict: FamilyConflict) => {
        decide(conflict, "mine")
      }}
      onUseTheirs={(conflict: FamilyConflict) => {
        decide(conflict, "theirs")
      }}
    />
  {/if}
  {#if error}
    <FamilyWriteFailed
      action="change"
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
    focusRequest={dialogShown ? null : inputCheck.focusRequest}
    submitLabel={translation.t("roadmaps.families.form.save")}
    busy={change.isPending}
    {available}
    onChange={(next: FamilyInput) => {
      values = next
    }}
    onSubmit={submit}
    onCancel={() => {
      onDone(null)
    }}
  />
  <FamilyChangeDialog
    open={confirming !== null}
    name={family.name}
    members={confirming?.members ?? []}
    membersChanged={confirming?.changed ?? false}
    saving={change.isPending}
    {available}
    returnFocus={() =>
      inputCheck.focusRequest === null && reviewRequest === null}
    onClosed={() => {
      dialogShown = false
    }}
    onConfirm={() => {
      if (confirming) write(confirming.members)
    }}
    onCancel={() => {
      confirming = null
    }}
  />
</div>
