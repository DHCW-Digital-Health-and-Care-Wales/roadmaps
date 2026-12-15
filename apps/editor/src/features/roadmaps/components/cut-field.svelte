<script lang="ts">
  import { createMeasure } from "@/lib/use-measure.svelte.ts"
  import { cn } from "@/lib/utils"

  import type { ShownContent } from "../shown-content"
  import CutControl from "./cut-control.svelte"
  import { PART_SEPARATOR, textRunsPastCut } from "./cut-measure"
  import ShownText from "./shown-text.svelte"

  interface CutFieldProps {
    /**
     * Names the field and its item after the control's "Show more" or "Show less", for
     * assistive technology: "of the description of First item".
     */
    subject: string
    /** The field's text, or its parts (an item's tags) read with commas between. */
    value: readonly ShownContent[]
  }

  /**
   * A text field's value, cut after three lines when it runs past them, with an ellipsis,
   * and a button under it that shows the rest in place and cuts it again (STY-066). A
   * field of three lines or fewer shows as it is, with no button. Opened it stays so until
   * it is shut or the card goes (D7). Its button stays while it is open, even if a resize
   * lets the field fit, so focus on "Show less" is not lost (D9). The text keeps its line
   * breaks, which the field's own class passes on.
   */
  const { subject, value }: CutFieldProps = $props()

  const id = $props.id()
  let open = $state(false)
  const text = $derived(value.map((part) => part.text).join(PART_SEPARATOR))
  const runsPast = createMeasure(() => text, textRunsPastCut, false)
</script>

<div {@attach runsPast.attach} {id} class={cn(!open && "line-clamp-3")}>
  {#each value as part, index (index)}{#if index > 0}{PART_SEPARATOR}{/if}<ShownText
      content={part}
    />{/each}
</div>
{#if runsPast.current || open}
  <CutControl
    controls={id}
    {open}
    onToggle={() => {
      open = !open
    }}
    {subject}
  />
{/if}
