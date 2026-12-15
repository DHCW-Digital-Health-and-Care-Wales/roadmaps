<script lang="ts">
  import { nestItemDetails, type NestedItemDetail } from "../nest-item-details"
  import type { ShownDetail } from "../shown-content"

  interface DetailListProps {
    details: readonly ShownDetail[]
    /**
     * A class for the text of the detail at this place in the order it is drawn, the
     * nested ones after the one above them: how a card cuts one (STY-066).
     */
    textClass?: ((index: number) => string | undefined) | undefined
  }

  /**
   * Details as the nested list a card shows: each under the last one shallower than it.
   * The card, the shut Details field and the conflict review share it, so a list reads
   * the same wherever it is shown (STY-039 S15, S17). Each detail's text is a block of its
   * own, so a card can measure the lines it takes, and a list of n lines is n lines tall.
   */
  const { details, textClass }: DetailListProps = $props()

  /** How many details a node holds, itself and those nested in it. */
  function countDetails(node: NestedItemDetail<ShownDetail>): number {
    return (
      1 + node.children.reduce((sum, child) => sum + countDetails(child), 0)
    )
  }

  /** The place in the order drawn of each node in `nodes`, starting at `start`. */
  function placesOf(
    nodes: readonly NestedItemDetail<ShownDetail>[],
    start: number,
  ): number[] {
    let offset = start
    return nodes.map((node) => {
      const own = offset
      offset += countDetails(node)
      return own
    })
  }

  const rootNodes = $derived(nestItemDetails(details))
</script>

{#snippet detailNodes(
  nodes: readonly NestedItemDetail<ShownDetail>[],
  start: number,
)}
  {@const places = placesOf(nodes, start)}
  <ul class="list-disc pl-5">
    {#each nodes as node, at (places[at] ?? start)}
      {@const own = places[at] ?? start}
      <li>
        <div data-detail="" lang={node.detail.lang} class={textClass?.(own)}>
          {node.detail.text}
        </div>
        {#if node.children.length > 0}
          {@render detailNodes(node.children, own + 1)}
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

{@render detailNodes(rootNodes, 0)}
