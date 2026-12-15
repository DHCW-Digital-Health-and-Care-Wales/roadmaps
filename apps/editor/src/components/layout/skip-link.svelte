<script lang="ts">
  import { useTranslation } from "@/i18n"

  import { MAIN_ID } from "./main-landmark"

  export interface SkipLinkProps {
    /** The main landmark, which takes focus. */
    main: HTMLElement | null
  }

  /** The first tab stop of every shell: straight to the page's content. */
  const { main }: SkipLinkProps = $props()
  const { t } = useTranslation()
</script>

<a
  href={`#${MAIN_ID}`}
  class="sr-only z-50 rounded-lg text-body-xs font-bold focus:not-sr-only focus:fixed focus:top-2 focus:left-4 focus:focus-fill focus:px-3 focus:py-2 md:focus:left-10"
  onclick={(event) => {
    // Hash history owns the URL fragment, so move focus without navigating.
    event.preventDefault()
    main?.focus()
  }}
>
  {t("layout.skipToContent")}
</a>
