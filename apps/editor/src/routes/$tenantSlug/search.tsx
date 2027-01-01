import { createFileRoute } from "@tanstack/react-router"

import { filtersIn } from "@/features/search/filters"
import { SearchPage } from "@/features/search/pages/search-page"
import { validateSearchAddress } from "@/features/search/search-address"

export const Route = createFileRoute("/$tenantSlug/search")({
  validateSearch: validateSearchAddress,
  component: TenantSearchRoute,
})

function TenantSearchRoute() {
  const { tenantSlug } = Route.useParams()
  const { q = "", ...filters } = Route.useSearch()
  return (
    <SearchPage
      tenantSlug={tenantSlug}
      words={q}
      filters={filtersIn(filters)}
    />
  )
}
