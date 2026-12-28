import { useLocation, useRouter } from "@tanstack/react-router"

/**
 * The page's own address, for a link that moves within the page without changing it, as
 * the router owns the fragment (ADR-004): opened in a new tab, it opens the page.
 */
export function usePageHref(): string {
  const router = useRouter()
  return router.history.createHref(useLocation().href)
}
