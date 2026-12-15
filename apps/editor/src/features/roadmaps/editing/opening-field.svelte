<script lang="ts">
  import type { Snippet } from "svelte"
  import type { Attachment } from "svelte/attachments"

  import { Button } from "@/components/ui/button"
  import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
  } from "@/components/ui/collapsible"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import FieldError from "../components/field-error.svelte"

  interface OpeningFieldProps {
    label: string | Snippet
    /**
     * Names the field after its button's "Change", "Add" or "Close", for assistive
     * technology: "organisations".
     */
    subject: string
    /** What the field holds, shown on one line while it is shut; `null` for nothing. */
    summary?: string | Snippet | null | undefined
    /** Said in place of `summary` while the field holds nothing: "No organisations". */
    none: string
    /** Said of the field under its label, shut or open (STY-038 S5). */
    hint?: string | undefined
    /**
     * What is wrong with what the field holds, as an instruction: said under its hint,
     * shut or open, and describing its button and its controls (STY-155 S2).
     */
    error?: string | undefined
    /** The field's button, which a form focuses when the field keeps it open. */
    ref?: HTMLButtonElement | null | undefined
    /**
     * The field's controls, drawn only while it is open; attach `focusOnOpen` to the
     * control that takes focus as it opens, which is whenever that control is first
     * drawn, so attach it to one that stays for as long as the field is open. What the
     * controls change is the caller's to hold, so shutting the field keeps it.
     */
    children: Snippet<[focusOnOpen: Attachment<HTMLElement>]>
    /**
     * Called as the field is shut by its button, for a field that holds more than its
     * controls show as kept, such as text typed but not yet added (STY-037 S19).
     */
    onShut?: (() => void) | undefined
  }

  /**
   * A form field of many controls that opens on request (EPC-009, _A field that opens on
   * request_). Shut, as it always starts: its label, one line of what it holds and a
   * button, "Change", or "Add" while it holds nothing. Open: the button reads "Close" and
   * says the field is open, and the controls show in place, as a group named by the label,
   * with focus on the one the field names. Shutting puts focus on the button.
   */
  let {
    label,
    subject,
    summary = null,
    none,
    hint,
    error,
    ref = $bindable(null),
    children,
    onShut,
  }: OpeningFieldProps = $props()

  const translation = useTranslation()
  const id = $props.id()
  const labelId = `${id}-label`
  const hintId = $derived(hint ? `${id}-hint` : undefined)
  const errorId = $derived(error ? `${id}-error` : undefined)
  const describedBy = $derived(
    [hintId, errorId].filter((each) => each !== undefined).join(" ") ||
      undefined,
  )

  let open = $state(false)
  // The control is drawn only while the field is open, so attaching runs as it opens.
  const focusOnOpen: Attachment<HTMLElement> = (control) => {
    control.focus()
  }

  const hasSummary = $derived(summary !== null)
  const action = $derived(open ? "close" : !hasSummary ? "add" : "change")
</script>

<Collapsible
  {open}
  onOpenChange={(opening: boolean) => {
    if (!opening) {
      onShut?.()
      // Not every browser focuses a button it is pressed with (Safari), and the
      // control that held focus is about to go.
      ref?.focus()
    }
    open = opening
  }}
  class="flex flex-col gap-1.5"
>
  <div class="flex items-center justify-between gap-3">
    <p id={labelId} class="font-bold">
      {#if typeof label === "string"}
        {label}
      {:else}
        {@render label()}
      {/if}
    </p>
    <CollapsibleTrigger>
      {#snippet child({ props: triggerProps })}
        <Button
          {...triggerProps}
          bind:ref
          type="button"
          variant="secondary"
          size="sm"
          aria-describedby={describedBy}
        >
          {translation.t(`roadmaps.edit.openingField.${action}`)}
          <span class="sr-only">{subject}</span>
        </Button>
      {/snippet}
    </CollapsibleTrigger>
  </div>
  {#if hint}
    <p id={hintId} class="text-muted-foreground">{hint}</p>
  {/if}
  {#if error && errorId}
    <FieldError id={errorId} message={error} />
  {/if}
  {#if !open}
    {#if !hasSummary}
      <p class="text-muted-foreground">{none}</p>
    {:else if typeof summary === "string"}
      <div class="wrap-break-word">{summary}</div>
    {:else if summary}
      <div class="wrap-break-word">{@render summary()}</div>
    {/if}
  {/if}
  <CollapsibleContent>
    {#snippet child({
      props: contentProps,
    }: {
      props: Record<string, unknown>
    })}
      <fieldset
        {...contentProps}
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        class={cn(
          typeof contentProps.class === "string"
            ? contentProps.class
            : undefined,
          "flex min-w-0 flex-col gap-2.5",
        )}
      >
        {@render children(focusOnOpen)}
      </fieldset>
    {/snippet}
  </CollapsibleContent>
</Collapsible>
