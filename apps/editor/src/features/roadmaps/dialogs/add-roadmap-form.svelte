<script lang="ts">
  import { LoaderCircle } from "@lucide/svelte"

  import InsetText from "@/components/layout/inset-text.svelte"
  import { Button } from "@/components/ui/button"
  import {
    DialogBody,
    DialogClose,
    DialogFooter,
    DialogForm,
  } from "@/components/ui/dialog"
  import { Input } from "@/components/ui/input"
  import {
    SHORT_NAME_MAX_LENGTH,
    shortNameAddress,
  } from "@/domain/roadmap/short-name"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { useTranslation } from "@/i18n"

  import FormField from "../components/form-field.svelte"
  import ChoiceField from "../editing/choice-field.svelte"
  import FixedField from "../editing/fixed-field.svelte"
  import { useRoadmapChoices } from "../editing/use-roadmap-choices.svelte.ts"
  import AddRoadmapFailed from "./add-roadmap-failed.svelte"
  import type { AddRoadmapFormProps } from "./dialog-types"
  import {
    type RefusableField,
    useNewRoadmapForm,
  } from "./use-new-roadmap-form.svelte.ts"

  /**
   * The longest product name and product lead a roadmap takes, in either data source, as
   * the API's (STY-129 D5), so a longer one can't be typed. The short name has none: its
   * own check says how long it may be.
   */
  const TITLE_MAX_LENGTH = 300
  const PRODUCT_LEAD_MAX_LENGTH = 200

  /**
   * The roadmap dialog's adding form (STY-041): a title and a short name, suggested from
   * the title and shown with the public address it gives, then a family, a category and a
   * product lead, each optional. "Add roadmap" writes at once: it shows it is working and
   * holds the fields until the write answers. What can't be sent, or is refused, is said
   * at its field, with focus on the first; a failure is said in the footer above the
   * buttons, where the Product Lead is looking and which stays in view (S7, STY-076 S5).
   * After the session has expired, "Add roadmap" asks to reconnect first, then adds what
   * the form then holds (STY-057).
   */
  const { labelledBy, roadmaps, onAdded, onClose }: AddRoadmapFormProps =
    $props()

  const translation = useTranslation()
  const id = $props.id()
  const form = useNewRoadmapForm(() => ({ roadmaps, onAdded, onClose }))
  const choices = useRoadmapChoices(true)
  const choiceFields = $derived(choices.fields(null))

  // A list read again, as after a reconnect, may no longer offer what was chosen: the
  // field says so, as when the write finds it gone, rather than send what it can't show.
  $effect.pre(() => {
    const unoffered = choiceFields.fields
      .filter(
        ({ name, options }) =>
          form.values[name] !== "" &&
          !options?.some(({ value }) => value === form.values[name]),
      )
      .map(({ name }) => name)
    if (unoffered.length > 0) form.dropChoices(unoffered)
  })

  const controls: Partial<Record<RefusableField, HTMLElement | undefined>> = {}
  function setControl(field: RefusableField, control: HTMLElement | null) {
    controls[field] = control ?? undefined
  }

  // Again once the field asked for is shown as it is, its list gone: the select that
  // had focus went with the list.
  const requestedIsFixed = $derived(
    choiceFields.fields.some(
      ({ name, fixed }) =>
        name === form.focusRequest?.field && fixed !== undefined,
    ),
  )
  const focusTrigger = $derived(
    form.focusRequest
      ? { request: form.focusRequest, fixed: requestedIsFixed }
      : null,
  )
  $effect(() => {
    if (focusTrigger) controls[focusTrigger.request.field]?.focus()
  })

  const add = useSessionAction(form.submit)
  function submit(event: SubmitEvent) {
    event.preventDefault()
    add(event.submitter)
  }

  const address = $derived(shortNameAddress(form.values.shortName))
</script>

<DialogForm aria-labelledby={labelledBy} novalidate onsubmit={submit}>
  <DialogBody>
    <FormField
      id={`${id}-title`}
      label={translation.t("roadmaps.edit.roadmapFields.title")}
      hint={translation.t("roadmaps.add.titleHint")}
      error={form.problems.title &&
        translation.t("roadmaps.edit.productNameRequired")}
    >
      {#snippet children(control)}
        <Input
          bind:ref={
            () => {
              const el = controls.title
              return el instanceof HTMLInputElement ? el : null
            },
            (el: HTMLInputElement | null) => {
              setControl("title", el)
            }
          }
          value={form.values.title}
          required
          maxlength={TITLE_MAX_LENGTH}
          autocomplete="off"
          readonly={form.busy}
          {...control}
          oninput={(event: Event & { currentTarget: HTMLInputElement }) => {
            form.change("title", event.currentTarget.value)
          }}
        />
      {/snippet}
    </FormField>
    <FormField
      id={`${id}-shortName`}
      label={translation.t("roadmaps.add.shortName")}
      hint={address
        ? translation.t("roadmaps.add.addressHint", { address })
        : translation.t("roadmaps.add.shortNameHint")}
      error={form.problems.shortName &&
        translation.t(
          `roadmaps.add.errors.shortName.${form.problems.shortName}`,
          { max: SHORT_NAME_MAX_LENGTH },
        )}
    >
      {#snippet children(control)}
        <Input
          bind:ref={
            () => {
              const el = controls.shortName
              return el instanceof HTMLInputElement ? el : null
            },
            (el: HTMLInputElement | null) => {
              setControl("shortName", el)
            }
          }
          value={form.values.shortName}
          required
          autocomplete="off"
          spellcheck={false}
          readonly={form.busy}
          {...control}
          oninput={(event: Event & { currentTarget: HTMLInputElement }) => {
            form.change("shortName", event.currentTarget.value)
          }}
        />
      {/snippet}
    </FormField>
    {#each choiceFields.fields as { name, label, options, disabled, fixed } (name)}
      {@const error =
        form.problems[name] &&
        translation.t(`roadmaps.add.errors.notListed.${name}`)}
      {#if options}
        <ChoiceField
          bind:ref={
            () => {
              const el = controls[name]
              return el instanceof HTMLSelectElement ? el : null
            },
            (el: HTMLSelectElement | null) => {
              setControl(name, el)
            }
          }
          id={`${id}-${name}`}
          {label}
          {options}
          value={form.values[name]}
          disabled={form.busy || disabled}
          {error}
          onChange={(value: string) => {
            form.change(name, value)
          }}
        />
      {:else if fixed}
        <FixedField
          bind:ref={
            () => {
              const el = controls[name]
              return el instanceof HTMLDivElement ? el : null
            },
            (el: HTMLDivElement | null) => {
              setControl(name, el)
            }
          }
          {label}
          text={fixed.text}
          notice={fixed.notice}
          {error}
        />
      {/if}
    {/each}
    <FormField
      id={`${id}-productLead`}
      label={translation.t("roadmaps.edit.roadmapFields.productLead")}
    >
      {#snippet children(control)}
        <Input
          value={form.values.productLead}
          maxlength={PRODUCT_LEAD_MAX_LENGTH}
          autocomplete="off"
          readonly={form.busy}
          {...control}
          oninput={(event: Event & { currentTarget: HTMLInputElement }) => {
            form.change("productLead", event.currentTarget.value)
          }}
        />
      {/snippet}
    </FormField>
    <InsetText class="py-2 pl-4">
      <p>{translation.t("roadmaps.add.note")}</p>
    </InsetText>
  </DialogBody>
  <DialogFooter>
    {#if form.failure}
      <AddRoadmapFailed
        failure={form.failure}
        onDismiss={form.dismissFailure}
        class="basis-full"
      />
    {/if}
    <Button
      type="submit"
      disabled={form.busy}
      focusableWhenDisabled
      aria-busy={form.busy}
    >
      {#if form.busy}
        <LoaderCircle
          data-icon="inline-start"
          aria-hidden="true"
          class="animate-spin"
        />
      {/if}
      {translation.t("roadmaps.add.submit")}
    </Button>
    <DialogClose type="button" disabled={form.busy}>
      {translation.t("common.cancel")}
    </DialogClose>
  </DialogFooter>
</DialogForm>
