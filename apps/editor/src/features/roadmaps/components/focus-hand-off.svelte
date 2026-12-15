<script lang="ts">
  import { type Snippet, untrack } from "svelte"

  interface FocusHandOffProps {
    /**
     * When this value flips, focus sitting inside the outgoing content is handed to the
     * incoming content's first button once it mounts.
     */
    key: boolean
    children: Snippet
  }

  /**
   * Hands focus between two controls that replace each other (a read-only member's Refresh
   * and More as the roadmap header sticks and lets go): `$effect.pre` checks whether focus
   * is inside before the outgoing control detaches, and `$effect` focuses the incoming
   * control's button right after mount, before `<main>`'s `rescueFocus` observer runs.
   */
  const { key, children }: FocusHandOffProps = $props()

  let holderEl: HTMLSpanElement | null = null
  let lastKey = untrack(() => key)
  let handOff = false

  $effect.pre(() => {
    if (key === lastKey) return
    lastKey = key
    handOff = Boolean(holderEl?.contains(document.activeElement))
  })

  $effect(() => {
    if (key !== lastKey || !handOff) return
    handOff = false
    holderEl?.querySelector("button")?.focus({ preventScroll: true })
  })
</script>

<span bind:this={holderEl} class="contents">
  {@render children()}
</span>
