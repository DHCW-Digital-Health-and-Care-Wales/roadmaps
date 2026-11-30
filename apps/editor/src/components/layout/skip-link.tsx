import type { RefObject } from "react"
import { useTranslation } from "react-i18next"

import { MAIN_ID } from "./main-landmark"

export interface SkipLinkProps {
  /** The main landmark, which takes focus. */
  main: RefObject<HTMLElement | null>
}

/** The first tab stop of every shell: straight to the page's content. */
export function SkipLink({ main }: SkipLinkProps) {
  const { t } = useTranslation()
  return (
    <a
      href={`#${MAIN_ID}`}
      className="sr-only z-50 rounded-lg text-body-xs font-bold focus:not-sr-only focus:fixed focus:top-2 focus:left-4 focus:focus-fill focus:px-3 focus:py-2 md:focus:left-10"
      onClick={(event) => {
        // Hash history owns the URL fragment, so move focus without navigating.
        event.preventDefault()
        main.current?.focus()
      }}
    >
      {t("layout.skipToContent")}
    </a>
  )
}
