<script lang="ts">
  import ChevronUp from "@lucide/svelte/icons/chevron-up"
  import { useStrings } from "../i18n"

  /**
   * Back-to-top button (from the Figma design). Appears after scrolling and
   * scrolls back to the top of the page. Honours reduced-motion via
   * the global stylesheet. On short screens (such as 400% zoom) it shrinks to
   * just the icon, keeping its text for screen readers.
   */
  // Starts hidden so the prerendered HTML matches; shows on the first scroll.
  let visible = $state(false)
  const strings = useStrings()

  function onScroll() {
    visible = window.scrollY > 300
  }

  // iOS Safari doesn't reliably scroll to the empty, zero-size #top anchor (and
  // does nothing if the hash is already #top), so scroll explicitly. The href
  // stays as the fallback without JavaScript.
  function scrollToTop(event: MouseEvent) {
    event.preventDefault()
    // Preventing the default also skips the browser's focus-start update, so do it.
    document.getElementById("top")?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, left: 0 })
  }
</script>

<svelte:window onscroll={onScroll} />

{#if visible}
  <a
    href="#top"
    onclick={scrollToTop}
    class="fixed right-6 bottom-6 z-50 inline-flex items-center gap-2 rounded-full bg-heading px-4 py-3 text-sm font-medium text-white shadow-lg transition-colors hover:bg-action short:right-2 short:bottom-2 short:p-2"
  >
    <ChevronUp class="h-5 w-5" aria-hidden="true" />
    <span class="short:sr-only">{strings.site.backToTop}</span>
  </a>
{/if}
