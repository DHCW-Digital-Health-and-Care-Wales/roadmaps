/**
 * DHCW's text link: link blue and underlined, losing the underline on hover, with the
 * yellow link focus. The one definition for the phase banner's feedback link, the
 * footer's links and the not-found link.
 */
export const textLinkClasses =
  "text-link underline outline-none hover:text-link-hover hover:no-underline focus-visible:focus-link"

/**
 * Compact bold action link (32px minimum hit target) used in status strips and snapshot
 * banners (`View published version`, `Back to shared draft`, STY-229). Call sites supply
 * their own foreground/hover colour tokens where the link sits on a tinted or framed bar.
 */
export const actionLinkClasses =
  "inline-flex min-h-8 items-center gap-1.5 text-body-xs font-bold underline underline-offset-4 outline-none focus-visible:focus-link"
