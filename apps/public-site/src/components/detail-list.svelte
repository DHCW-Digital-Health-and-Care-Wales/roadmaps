<script lang="ts">
  import { useLanguage } from "../i18n"
  import type { OutlineLine, Outlines } from "../lib/types"

  /**
   * An item's details in the page's language, as nested lists: each line with a
   * deeper `level` sits under the line above. A page in a language with no outline
   * shows the English one whole, marked `lang="en"` like `<RichText>`, so screen
   * readers switch pronunciation (WCAG 2.2 SC 3.1.2).
   */
  interface Props {
    details: Outlines
    class?: string
  }

  interface OutlineNode {
    readonly index: number
    readonly text: string
    readonly children: readonly OutlineNode[]
  }

  /**
   * Groups lines from `start` on at `level` or deeper into a tree, returning
   * the nodes and where they end. Indexes key the items: the text never
   * reorders, and lines can repeat.
   */
  function nest(
    lines: readonly OutlineLine[],
    start: number,
    level: number,
  ): [OutlineNode[], number] {
    const nodes: OutlineNode[] = []
    let i = start
    let line = lines[i]
    while (line && line.level >= level) {
      const index = i
      let children: OutlineNode[] = []
      i++
      const next = lines[i]
      if (next && next.level > line.level) {
        const [nested, after] = nest(lines, i, next.level)
        children = nested
        i = after
      }
      nodes.push({ index, text: line.text, children })
      line = lines[i]
    }
    return [nodes, i]
  }

  const { details, class: className = "" }: Props = $props()
  const language = useLanguage()
  const own = $derived(details[language.lang])
  const lines = $derived(own.length > 0 ? own : details.en)
  const nodes = $derived(nest(lines, 0, 0)[0])
</script>

{#snippet renderNodes(items: readonly OutlineNode[])}
  {#each items as node (node.index)}
    <li>
      {node.text}{#if node.children.length > 0}<ul
          class="mt-1 list-disc space-y-1 pl-5"
        >
          {@render renderNodes(node.children)}
        </ul>{/if}
    </li>
  {/each}
{/snippet}

<ul
  lang={own.length > 0 ? undefined : "en"}
  class="list-disc space-y-1 pl-5 text-ink-900 {className}"
>
  {@render renderNodes(nodes)}
</ul>
