import { createFileRoute } from "@tanstack/react-router"
import { useSyncExternalStore } from "react"

import { SearchPage } from "@/features/search/pages/search-page"
import {
  searchIn,
  validateSearchAddress,
} from "@/features/search/search-address"

export const Route = createFileRoute("/$tenantSlug/search")({
  validateSearch: validateSearchAddress,
  // The notice of a search that may have been lost is for the page as it was first opened
  // after signing in, before anything is searched for (STY-321 S5).
  beforeLoad: ({ context, search }) => {
    if (Object.keys(validateSearchAddress(search)).length > 0) {
      context.keptSearch.dismissRefusal()
    }
  },
  onLeave: ({ context }) => {
    context.keptSearch.dismissRefusal()
  },
  component: TenantSearchRoute,
})

function TenantSearchRoute() {
  const { tenantSlug } = Route.useParams()
  const { subscribe, getSnapshot } = Route.useRouteContext({
    select: ({ keptSearch }) => keptSearch,
  })
  const refusedFor = useSyncExternalStore(subscribe, getSnapshot)
  return (
    <SearchPage
      tenantSlug={tenantSlug}
      mayHaveLostSearch={refusedFor === tenantSlug}
      {...searchIn(Route.useSearch())}
    />
  )
}
