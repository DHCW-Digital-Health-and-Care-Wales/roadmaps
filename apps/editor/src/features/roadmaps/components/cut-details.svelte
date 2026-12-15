<script lang="ts">
  import { createMeasure } from "@/lib/use-measure.svelte.ts"
  import { cn } from "@/lib/utils"

  import type { ShownDetail } from "../shown-content"
  import CutControl from "./cut-control.svelte"
  import { clampOf, detailCuts } from "./cut-measure"
  import DetailList from "./detail-list.svelte"

  interface CutDetailsProps {
    details: readonly ShownDetail[]
    /** As `CutField`'s `subject`. */
    subject: string
  }

  /**
   * A list of details, cut at its third line as drawn, every line a detail wraps onto and
   * every nested detail counting, with the same button as `CutField`. A browser's own
   * line clamp would end the third line in an ellipsis even where a detail ends there, so
   * the list is held to three lines by its height, and only the detail the cut falls
   * within is clamped, to the lines it has left (`detailCuts`). As in `CutField`, the
   * button stays while the list is open (D9).
   */
  const { details, subject }: CutDetailsProps = $props()

  const id = $props.id()
  let open = $state(false)
  const cuts = createMeasure(() => JSON.stringify(details), detailCuts, "")
  const cutAtThree = $derived(cuts.current !== "" && !open)
</script>

<div
  {@attach cuts.attach}
  {id}
  class={cn(cutAtThree && "max-h-[calc(3*1lh)] overflow-hidden")}
>
  <DetailList
    {details}
    textClass={(index: number) =>
      cutAtThree ? clampOf(cuts.current, index) : undefined}
  />
</div>
{#if cuts.current !== "" || open}
  <CutControl
    controls={id}
    {open}
    onToggle={() => {
      open = !open
    }}
    {subject}
  />
{/if}
