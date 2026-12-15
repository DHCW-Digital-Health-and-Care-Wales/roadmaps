<script lang="ts" module>
  import type {
    FamilyField,
    FamilyInput,
    FamilyInputProblems,
  } from "@/domain/roadmap/family-changes"

  export interface FamilyFormProps {
    labelledBy: string
    values: FamilyInput
    /** What the last attempt found wrong, each shown by its field (S6). */
    problems: FamilyInputProblems
    /** A field to move focus to: each new request moves it once. */
    focusRequest: { readonly field: FamilyField } | null
    submitLabel: string
    busy: boolean
    /** Whether saving is available: only with a usable family list (S7). */
    available: boolean
    onChange: (values: FamilyInput) => void
    onSubmit: () => void
    onCancel: () => void
  }
</script>

<script lang="ts">
  import { onMount } from "svelte"

  import { Button } from "@/components/ui/button"
  import { Input } from "@/components/ui/input"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { useTranslation } from "@/i18n"

  import FormField from "../components/form-field.svelte"
  import RoadmapSwatch from "../components/roadmap-swatch.svelte"

  /**
   * A family's English name and colour, with a swatch of the colour as typed, each field's
   * problem linked to it, then the save button and Cancel (or Escape). Checks nothing
   * itself: the caller checks on submit and passes the problems back. Submitted after the
   * session has expired, it asks to reconnect first, then submits (STY-057).
   *
   * Editable form inputs carry no `lang="en"` (ADR-008 DEF-042).
   */
  const {
    labelledBy,
    values,
    problems,
    focusRequest,
    submitLabel,
    busy,
    available,
    onChange,
    onSubmit,
    onCancel,
  }: FamilyFormProps = $props()

  const translation = useTranslation()
  const id = $props.id()

  let nameEl = $state<HTMLInputElement | null>(null)
  let colourEl = $state<HTMLInputElement | null>(null)

  onMount(() => {
    nameEl?.focus()
  })

  $effect(() => {
    if (focusRequest === null) return
    const target = focusRequest.field === "name" ? nameEl : colourEl
    target?.focus()
  })

  const save = useSessionAction(() => {
    onSubmit()
  })

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault()
    if (!busy && available) {
      save(event.submitter instanceof HTMLElement ? event.submitter : null)
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape" || busy) return
    event.preventDefault()
    onCancel()
  }
</script>

<!-- Escape is a shortcut for Cancel, which is a button in the form. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form
  aria-labelledby={labelledBy}
  novalidate
  onsubmit={handleSubmit}
  onkeydown={handleKeyDown}
  class="flex max-w-md flex-col gap-4"
>
  <FormField
    id={`${id}-name`}
    label={translation.t("roadmaps.families.form.name")}
    error={problems.name
      ? translation.t(`roadmaps.families.form.errors.${problems.name}`)
      : undefined}
  >
    {#snippet children(control)}
      <Input
        bind:ref={nameEl}
        value={values.name}
        autocomplete="off"
        readonly={busy}
        spellcheck={true}
        maxlength={300}
        {...control}
        oninput={(event: Event & { currentTarget: HTMLInputElement }) => {
          onChange({ ...values, name: event.currentTarget.value })
        }}
      />
    {/snippet}
  </FormField>

  <FormField
    id={`${id}-colour`}
    label={translation.t("roadmaps.families.form.colour")}
    hint={translation.t("roadmaps.families.form.colourHint")}
    error={problems.colour
      ? translation.t(`roadmaps.families.form.errors.${problems.colour}`)
      : undefined}
  >
    {#snippet children(control)}
      <div class="flex items-stretch gap-2.5">
        <RoadmapSwatch colour={values.colour.trim().toLowerCase()} />
        <Input
          bind:ref={colourEl}
          value={values.colour}
          autocomplete="off"
          readonly={busy}
          spellcheck={false}
          class="max-w-40"
          {...control}
          oninput={(event: Event & { currentTarget: HTMLInputElement }) => {
            onChange({ ...values, colour: event.currentTarget.value })
          }}
        />
      </div>
    {/snippet}
  </FormField>

  <div class="flex flex-wrap gap-3">
    <Button
      type="submit"
      disabled={busy || !available}
      focusableWhenDisabled
      aria-busy={busy}
    >
      {submitLabel}
    </Button>
    <Button
      type="button"
      variant="secondary"
      disabled={busy}
      onclick={onCancel}
    >
      {translation.t("common.cancel")}
    </Button>
  </div>
</form>
