import { createFileRoute } from "@tanstack/react-router"

import { SearchPage } from "@/features/search/pages/search-page"
import {
  searchIn,
  validateSearchAddress,
} from "@/features/search/search-address"

export const Route = createFileRoute("/$tenantSlug/search")({
  validateSearch: validateSearchAddress,
  component: TenantSearchRoute,
})

function TenantSearchRoute() {
  const { tenantSlug } = Route.useParams()
  return <SearchPage tenantSlug={tenantSlug} {...searchIn(Route.useSearch())} />
}
