import { createFileRoute } from "@tanstack/react-router"

import { InvitationAcceptPage } from "@/features/auth/pages/invitation-accept-page"
import { invitationGate } from "@/features/auth/route-guards"

/** An invitation link's page, `/#/invitations/accept?token=…` (STY-112 D5, D15). */
export const Route = createFileRoute("/invitations/accept")({
  beforeLoad: invitationGate,
  // The token is the page's alone: leaving it lets go of it.
  onLeave: ({ context }) => {
    context.invitationToken.clear()
  },
  staticData: { shell: "gate" },
  component: InvitationAcceptRoute,
})

function InvitationAcceptRoute() {
  const tokens = Route.useRouteContext({
    select: (context) => context.invitationToken,
  })
  return <InvitationAcceptPage tokens={tokens} />
}
