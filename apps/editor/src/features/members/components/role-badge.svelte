<script lang="ts" module>
  import type { Member } from "@/domain/members/member"

  export interface RoleBadgeProps {
    role: Member["role"]
  }
</script>

<script lang="ts">
  import { Badge } from "@/components/ui/badge"
  import { roleName, shippedRole } from "@/features/auth/role-name"
  import { useTranslation } from "@/i18n"

  /** Each shipped role's tag colour, as the agreed directory draws them (1B1). */
  const roleBadgeVariants = {
    admin: "info",
    product_lead: "success",
    viewer: "neutral",
  } as const

  const { role }: RoleBadgeProps = $props()

  const translation = useTranslation()
  const shipped = $derived(shippedRole(role))
</script>

<Badge variant={shipped === undefined ? "neutral" : roleBadgeVariants[shipped]}>
  {roleName(role, translation.t)}
</Badge>
