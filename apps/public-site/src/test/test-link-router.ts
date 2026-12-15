import { goto } from "$app/navigation"
import { isPlainClick } from "../lib/plain-click"
import { SITE_BASE } from "../lib/router"

/**
 * Mimics SvelteKit's client-side `<a>` click interception in jsdom tests so
 * clicking internal resolved links navigates through the `$app/navigation` mock.
 * Returns a teardown function to remove the listener in `afterEach`.
 */
export function installTestLinkRouter(): () => void {
  const onClick = (event: MouseEvent) => {
    if (!isPlainClick(event)) return
    const target = event.target
    if (!(target instanceof Element)) return
    const anchor = target.closest("a[href]")
    if (!(anchor instanceof HTMLAnchorElement)) return
    if (
      anchor.target ||
      anchor.hasAttribute("download") ||
      anchor.hasAttribute("data-sveltekit-reload")
    ) {
      return
    }
    const rawHref = anchor.getAttribute("href") ?? ""
    if (!rawHref || rawHref.startsWith("#")) return
    const url = new URL(anchor.href, window.location.href)
    if (url.origin !== window.location.origin) return
    if (!url.pathname.startsWith(SITE_BASE)) return

    event.preventDefault()
    void goto(`${url.pathname}${url.search}${url.hash}`)
  }

  document.addEventListener("click", onClick)
  return () => {
    document.removeEventListener("click", onClick)
  }
}
