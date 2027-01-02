import { createFileRoute } from "@tanstack/react-router"

import { MembersPage } from "@/features/members/pages/members-page"

export const Route = createFileRoute("/$tenantSlug/members_/$personId")({
  component: TenantMemberRoute,
})

function TenantMemberRoute() {
  return <MembersPage {...Route.useParams()} />
}
