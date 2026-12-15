<script lang="ts">
  import ArrowRight from "@lucide/svelte/icons/arrow-right"
  import type { Snippet } from "svelte"
  import type { ResolvedPathname } from "$app/types"

  /**
   * A link onward to another page in the site, ending with a right arrow.
   * `clientSide` opens it without a reload; turn it off where the page should
   * load in full (such as links out of the static 404 page).
   */
  interface Props {
    href: ResolvedPathname
    clientSide?: boolean
    class?: string
    children: Snippet
  }

  const {
    href,
    clientSide = true,
    class: className = "",
    children,
  }: Props = $props()
</script>

<a
  {href}
  data-sveltekit-reload={clientSide ? undefined : ""}
  class="inline-flex items-center gap-2 font-medium text-action underline underline-offset-4 hover:no-underline {className}"
>
  {@render children()}
  <ArrowRight class="h-4 w-4" aria-hidden="true" />
</a>
