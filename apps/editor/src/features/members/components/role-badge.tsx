import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import type { Member } from "@/domain/members/member"
import { roleName, shippedRole } from "@/features/auth/role-name"

/** Each shipped role's tag colour, as the agreed directory draws them (1B1). */
const roleBadgeVariants = {
  admin: "info",
  product_lead: "success",
  viewer: "neutral",
} as const

export function RoleBadge({ role }: { role: Member["role"] }) {
  const { t } = useTranslation()
  const shipped = shippedRole(role)
  return (
    <Badge
      variant={shipped === undefined ? "neutral" : roleBadgeVariants[shipped]}
    >
      {roleName(role, t)}
    </Badge>
  )
}
