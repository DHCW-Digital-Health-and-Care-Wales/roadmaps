import { createFileRoute } from "@tanstack/react-router"

import { SearchPage } from "@/features/search/pages/search-page"
import {
  searchIn,
  validateSearchAddress,
} from "@/features/search/search-address"

export const Route = createFileRoute("/$tenantSlug/search")({
  validateSearch: validateSearchAddress,
  // The notice of a search that may have been lost is for the page as it was first opened
  // after signing in, before anything is searched for (STY-321 S5). Another organisation's is
  // this same route, which isn't left for it.
  beforeLoad: ({ context, params, search }) => {
    const { refusal } = context.keptSearch
    if (
      Object.keys(search).length > 0 ||
      refusal.getSnapshot() !== params.tenantSlug
    ) {
      refusal.dismiss()
    }
  },
  onLeave: ({ context }) => {
    context.keptSearch.refusal.dismiss()
  },
  component: TenantSearchRoute,
})

function TenantSearchRoute() {
  const { tenantSlug } = Route.useParams()
  const refusal = Route.useRouteContext({
    select: ({ keptSearch }) => keptSearch.refusal,
  })
  return (
    <SearchPage
      tenantSlug={tenantSlug}
      refusal={refusal}
      {...searchIn(Route.useSearch())}
    />
  )
}
