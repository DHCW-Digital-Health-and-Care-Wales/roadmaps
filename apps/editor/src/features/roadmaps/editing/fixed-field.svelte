<script lang="ts">
  import type { Snippet } from "svelte"

  import FieldError from "../components/field-error.svelte"
  import type { FixedText } from "./edit-form-types"

  interface FixedFieldProps {
    label: string | Snippet
    text: FixedText
    /** Why it can't be changed. */
    notice: string
    /**
     * What a form refused about the field. While it is given the field can take focus,
     * through `ref`, as a group named by its label and described by the message: it has
     * no control to take it.
     */
    error?: string | undefined
    ref?: HTMLDivElement | null | undefined
  }

  /** A field shown as it is, not edited, with a notice of why (STY-028 S6, STY-037 S20). */
  let {
    label,
    text,
    notice,
    error,
    ref = $bindable(null),
  }: FixedFieldProps = $props()

  const id = $props.id()
  const labelId = `${id}-label`
  const errorId = `${id}-error`
</script>

<!-- Programmatic focus lands here (`tabindex="-1"`) when the form refuses a read-only field. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  bind:this={ref}
  role={error ? "group" : undefined}
  tabindex={error ? -1 : undefined}
  aria-labelledby={error ? labelId : undefined}
  aria-describedby={error ? errorId : undefined}
  class="flex flex-col gap-1.5 outline-none focus-visible:focus-ring"
>
  <p id={labelId} class="font-bold">
    {#if typeof label === "string"}
      {label}
    {:else}
      {@render label()}
    {/if}
  </p>
  {#if error}
    <FieldError id={errorId} message={error} />
  {/if}
  {#if typeof text === "string"}
    <p>{text}</p>
  {:else if typeof text === "function"}
    {@render text()}
  {:else}
    <p lang={text.lang}>{text.text}</p>
  {/if}
  <p class="text-muted-foreground">{notice}</p>
</div>
