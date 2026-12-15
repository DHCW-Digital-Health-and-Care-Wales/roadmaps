<script lang="ts" module>
  import type { Snippet } from "svelte"

  /** What a field's control takes to be named, described and marked by the field. */
  export interface FormFieldControl {
    id: string
    "aria-invalid": true | undefined
    "aria-describedby": string | undefined
  }

  export interface FormFieldProps {
    /** The control's id, which the label, the hint and the message are tied to. */
    id: string
    label: string
    /** Said of the field under its label, whatever it holds. */
    hint?: string | Snippet | undefined
    /** What is wrong with the field, as an instruction. */
    error?: string | undefined
    /** Put an inline refusal below its control, as for the invitation address. */
    errorBelow?: boolean | undefined
    /** The control, given what ties it to the field. */
    children: Snippet<[FormFieldControl]>
  }
</script>

<script lang="ts">
  import { Label } from "@/components/ui/label"

  import FieldError from "./field-error.svelte"

  /**
   * One field of a form: its label, then a hint, any error above or below the
   * control, which the hint and the message describe and the message marks invalid.
   */
  const {
    id,
    label,
    hint,
    error,
    errorBelow = false,
    children,
  }: FormFieldProps = $props()

  const hintId = $derived(`${id}-hint`)
  const errorId = $derived(`${id}-error`)
  const describedBy = $derived.by(() => {
    const ids = [
      hint !== undefined && hint !== "" ? hintId : null,
      error ? errorId : null,
    ].filter((each) => each !== null)
    return ids.length > 0 ? ids.join(" ") : undefined
  })
  const control = $derived<FormFieldControl>({
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
  })
</script>

<div class="flex flex-col gap-1.5">
  <Label for={id}>{label}</Label>
  {#if typeof hint === "function"}
    <p id={hintId} class="text-muted-foreground">{@render hint()}</p>
  {:else if hint}
    <p id={hintId} class="text-muted-foreground">{hint}</p>
  {/if}
  {#if !errorBelow && error}
    <FieldError id={errorId} message={error} />
  {/if}
  {@render children(control)}
  {#if errorBelow && error}
    <FieldError id={errorId} message={error} />
  {/if}
</div>
