<script lang="ts" generics="F extends string">
  import { type Snippet, untrack } from "svelte"

  import { Button } from "@/components/ui/button"
  import { Checkbox } from "@/components/ui/checkbox"
  import {
    DialogBody,
    DialogClose,
    DialogFooter,
    DialogForm,
  } from "@/components/ui/dialog"
  import { Input } from "@/components/ui/input"
  import { Textarea } from "@/components/ui/textarea"
  import { isCalendarDate } from "@/domain/roadmap/calendar-date"
  import { tooLong } from "@/domain/roadmap/field-length"
  import {
    type DetailLine,
    detailsOf,
    detailsValue,
  } from "@/domain/roadmap/item-details"
  import { tagsOf, tagsValue } from "@/domain/roadmap/roadmap-changes"
  import { useTranslation } from "@/i18n"

  import FieldName from "../components/field-name.svelte"
  import FormField from "../components/form-field.svelte"
  import ShownText from "../components/shown-text.svelte"
  import ChoiceField from "./choice-field.svelte"
  import DetailsField from "./details-field.svelte"
  import type {
    ChangedValues,
    EditFormField,
    FieldError,
  } from "./edit-form-types"
  import FixedField from "./fixed-field.svelte"
  import OpeningField from "./opening-field.svelte"
  import TagsField from "./tags-field.svelte"

  /**
   * A control the form focuses: a field's input, text area or select, or the button of
   * one that opens on request.
   */
  type FieldControl =
    | HTMLInputElement
    | HTMLTextAreaElement
    | HTMLSelectElement
    | HTMLButtonElement

  interface EditFormProps {
    /** The fields, in order; the dialog gives the first its focus. */
    fields: readonly EditFormField<F>[]
    /** Each field's value as the form opens: the English, pending or not. */
    initial: Record<F, string>
    /** The id of the heading naming what is edited. */
    labelledBy: string
    /**
     * Confirms the form, with each value changed from `initial` (trimmed at its ends, as
     * the comparison is): a field left as it opened is no edit, whatever has been read
     * since, and neither is one that is `fixed` when the form is confirmed.
     */
    onDone: (values: ChangedValues<F>) => void
    /** What the button that confirms the form says, if not "Done". */
    confirmLabel?: string | undefined
    /**
     * A second button that confirms the form, after the first: its label, and what it
     * is given in place of `onDone` ("Add and start another", STY-046 S4).
     */
    another?:
      { label: string; onDone: (values: ChangedValues<F>) => void } | undefined
    /** Said under the fields, above the buttons. */
    note?: Snippet | undefined
    /**
     * Puts focus in the first field as the form is drawn. A dialog gives the form it
     * opens on its first focus (`FormDialog`); a form drawn in an open dialog, in place
     * of one just confirmed, takes it itself.
     */
    takesFocus?: boolean | undefined
    /**
     * Holds every value to its field's bounds, as changed, whatever the form opened
     * with: a form that adds, whose opening values (a quick add's title) are not yet
     * held anywhere (STY-155 S2).
     */
    adds?: boolean | undefined
  }

  /**
   * What keeps `field` from being confirmed with `value`, trimmed: a required field with
   * nothing in it, text changed from `opened` to more than its `maxLength`, a tag more
   * than it that the field did not open with, a date the browser couldn't read (a
   * half-typed one reads as none), or a date changed from `opened` to one after today. A
   * value left as it opened is no edit, so one already too long, or a date already after
   * today, never holds up the other fields; a form that adds opens on nothing held, so
   * gives `opened` as `""`.
   */
  function fieldError(
    field: EditFormField<F>,
    {
      value,
      opened: openedValue,
      badInput,
    }: { value: string; opened: string; badInput: boolean },
  ): FieldError | null {
    if (field.required && value === "") return field.required
    const max = field.maxLength
    if (max !== undefined && value !== openedValue) {
      if (field.tags) {
        const kept = new Set(tagsOf(openedValue))
        const added = tagsOf(value).filter((tag) => !kept.has(tag))
        if (added.some((tag) => tooLong(tag, max))) {
          return { kind: "tagTooLong", max }
        }
      } else if (tooLong(value, max)) {
        return { kind: "tooLong", max }
      }
    }
    if (!field.date) return null
    if (badInput || (value !== "" && !isCalendarDate(value))) {
      return "dateInvalid"
    }
    if (value === openedValue) return null
    // Both `YYYY-MM-DD`, so they compare as text.
    return value > field.date.today() ? "dateInFuture" : null
  }

  /**
   * The editing form of the item dialog (STY-025 S1, S4; STY-044) and of the roadmap
   * dialog (STY-025 S5, STY-043): a labelled field each, typed, chosen from a list
   * (STY-028), ticked from one that opens on request (STY-034, STY-038), tags added,
   * renamed and removed (STY-037), details written as an outline (STY-039) or a date
   * picked (STY-036), or shown read-only when it can't be changed, then "Done" to keep the
   * values pending and the dialog's Cancel to leave them.
   */
  const {
    fields,
    initial,
    labelledBy,
    onDone,
    confirmLabel,
    another,
    note,
    takesFocus = false,
    adds = false,
  }: EditFormProps = $props()

  const translation = useTranslation()
  const id = $props.id()
  const opened: Record<F, string> = untrack(() => ({ ...initial }))
  let values = $state.raw<Record<F, string>>(untrack(() => ({ ...initial })))
  let errors = $state.raw<Partial<Record<F, FieldError>>>({})
  // Draws the date input's max again on focus, so a form left open past midnight takes today.
  let dateTick = $state(0)
  const controls: Partial<Record<F, FieldControl>> = {}

  function setControl(name: F, control: FieldControl | null) {
    controls[name] = control ?? undefined
  }

  const firstField = $derived(fields[0]?.name)

  $effect(() => {
    if (takesFocus && firstField !== undefined) {
      controls[firstField]?.focus()
    }
  })

  function change(name: F, value: string) {
    values = { ...values, [name]: value }
  }

  function errorMessageFor(name: F): string | undefined {
    const error: FieldError | undefined = errors[name]
    if (!error) return undefined
    return typeof error === "string"
      ? translation.t(`roadmaps.edit.${error}`)
      : translation.t(`roadmaps.edit.${error.kind}`, { max: error.max })
  }

  /**
   * The values to confirm, each changed since the form opened; or `null`, with each
   * field's error shown and focus on the first, when a field keeps the form open.
   */
  function confirmed(): ChangedValues<F> | null {
    const trimmed = Object.fromEntries(
      fields.map(({ name }) => [name, values[name].trim()]),
    ) as Record<F, string>
    const found = Object.fromEntries(
      fields.flatMap((field) => {
        const error = fieldError(field, {
          value: trimmed[field.name],
          opened: adds ? "" : opened[field.name].trim(),
          badInput: controls[field.name]?.validity.badInput ?? false,
        })
        return error ? [[field.name, error]] : []
      }),
    ) as Partial<Record<F, FieldError>>
    errors = found
    const invalid = fields.find(({ name }) => found[name])
    if (invalid) {
      controls[invalid.name]?.focus()
      return null
    }
    const changed: ChangedValues<F> = {}
    for (const { name, fixed } of fields) {
      // A field shown read-only is no edit, whatever it held before it was fixed.
      if (!fixed && trimmed[name] !== opened[name].trim()) {
        changed[name] = trimmed[name]
      }
    }
    return changed
  }

  function submit(event: SubmitEvent) {
    event.preventDefault()
    const next = confirmed()
    if (next) onDone(next)
  }
</script>

<DialogForm aria-labelledby={labelledBy} novalidate onsubmit={submit}>
  <DialogBody>
    {#each fields as field (field.name)}
      {@const controlId = `${id}-${field.name}`}
      {@const message = errorMessageFor(field.name)}
      {#snippet fieldLabel()}
        <FieldName field={field.name} text={field.label} />
      {/snippet}

      {#if field.fixed}
        <FixedField
          label={fieldLabel}
          text={field.fixed.text}
          notice={field.fixed.notice}
        />
      {:else if field.options && field.many}
        {@const options = field.options}
        {@const many = field.many}
        {@const chosen = many.ofValue(values[field.name])}
        {@const ticked = new Set(chosen)}
        {@const summaryContent = many.summary(chosen)}
        {#snippet manySummary()}
          {#if typeof summaryContent === "string"}
            {summaryContent}
          {:else if summaryContent !== null}
            <ShownText content={summaryContent} />
          {/if}
        {/snippet}
        <OpeningField
          label={fieldLabel}
          subject={many.subject}
          summary={summaryContent !== null ? manySummary : null}
          none={many.none}
          hint={field.hint}
        >
          {#snippet children(focusOnOpen)}
            {#each options as option, index (option.value)}
              <label class="flex min-h-10 cursor-pointer items-center gap-3">
                <Checkbox
                  {@attach index === 0 ? focusOnOpen : undefined}
                  checked={ticked.has(option.value)}
                  disabled={field.disabled}
                  onCheckedChange={(checked: boolean) => {
                    const next = new Set(many.ofValue(values[field.name]))
                    if (checked) next.add(option.value)
                    else next.delete(option.value)
                    change(field.name, many.toValue([...next]))
                  }}
                />
                <span lang={option.lang} class="min-w-0 wrap-break-word">
                  {option.label}
                </span>
              </label>
            {/each}
          {/snippet}
        </OpeningField>
      {:else if field.tags}
        <TagsField
          bind:ref={
            () => {
              const el = controls[field.name]
              return el instanceof HTMLButtonElement ? el : null
            },
            (el: HTMLButtonElement | null) => {
              setControl(field.name, el)
            }
          }
          label={fieldLabel}
          error={message}
          initial={tagsOf(values[field.name])}
          inUse={field.tags.inUse}
          onChange={(nextTags: readonly string[]) => {
            change(field.name, tagsValue(nextTags))
          }}
        />
      {:else if field.details}
        <DetailsField
          bind:ref={
            () => {
              const el = controls[field.name]
              return el instanceof HTMLButtonElement ? el : null
            },
            (el: HTMLButtonElement | null) => {
              setControl(field.name, el)
            }
          }
          label={field.label}
          error={message}
          initial={detailsOf(values[field.name])}
          asListed={values[field.name] === opened[field.name]
            ? field.details.asListed
            : null}
          onChange={(nextDetails: readonly DetailLine[]) => {
            change(field.name, detailsValue(nextDetails))
          }}
        />
      {:else if field.options}
        <ChoiceField
          bind:ref={
            () => {
              const el = controls[field.name]
              return el instanceof HTMLSelectElement ? el : null
            },
            (el: HTMLSelectElement | null) => {
              setControl(field.name, el)
            }
          }
          id={controlId}
          label={field.label}
          options={field.options}
          value={values[field.name]}
          disabled={field.disabled}
          error={message}
          onChange={(nextValue: string) => {
            change(field.name, nextValue)
          }}
        />
      {:else if field.date}
        {@const date = field.date}
        <FormField id={controlId} label={field.label} error={message}>
          {#snippet children(control)}
            <div class="flex flex-wrap items-center gap-3">
              <Input
                bind:ref={
                  () => {
                    const el = controls[field.name]
                    return el instanceof HTMLInputElement ? el : null
                  },
                  (el: HTMLInputElement | null) => {
                    setControl(field.name, el)
                  }
                }
                type="date"
                max={dateTick >= 0 ? date.today() : undefined}
                value={values[field.name]}
                class="w-auto"
                {...control}
                onfocus={() => {
                  dateTick += 1
                }}
                oninput={(
                  event: Event & { currentTarget: HTMLInputElement },
                ) => {
                  change(field.name, event.currentTarget.value)
                }}
                onchange={(
                  event: Event & { currentTarget: HTMLInputElement },
                ) => {
                  change(field.name, event.currentTarget.value)
                }}
              />
              <Button
                type="button"
                variant="secondary"
                onclick={() => {
                  change(field.name, date.today())
                }}
              >
                {translation.t("roadmaps.edit.today")}
              </Button>
            </div>
          {/snippet}
        </FormField>
      {:else if field.multiline}
        <FormField id={controlId} label={field.label} error={message}>
          {#snippet children(control)}
            <Textarea
              bind:ref={
                () => {
                  const el = controls[field.name]
                  return el instanceof HTMLTextAreaElement ? el : null
                },
                (el: HTMLTextAreaElement | null) => {
                  setControl(field.name, el)
                }
              }
              value={values[field.name]}
              {...control}
              oninput={(
                event: Event & { currentTarget: HTMLTextAreaElement },
              ) => {
                change(field.name, event.currentTarget.value)
              }}
            />
          {/snippet}
        </FormField>
      {:else}
        <FormField id={controlId} label={field.label} error={message}>
          {#snippet children(control)}
            <Input
              bind:ref={
                () => {
                  const el = controls[field.name]
                  return el instanceof HTMLInputElement ? el : null
                },
                (el: HTMLInputElement | null) => {
                  setControl(field.name, el)
                }
              }
              value={values[field.name]}
              {...control}
              oninput={(event: Event & { currentTarget: HTMLInputElement }) => {
                change(field.name, event.currentTarget.value)
              }}
            />
          {/snippet}
        </FormField>
      {/if}
    {/each}
    {@render note?.()}
  </DialogBody>
  <DialogFooter>
    <Button type="submit">
      {confirmLabel ?? translation.t("roadmaps.edit.done")}
    </Button>
    {#if another}
      <Button
        type="button"
        variant="secondary"
        onclick={() => {
          const next = confirmed()
          if (next) another.onDone(next)
        }}
      >
        {another.label}
      </Button>
    {/if}
    <DialogClose type="button">{translation.t("common.cancel")}</DialogClose>
  </DialogFooter>
</DialogForm>
