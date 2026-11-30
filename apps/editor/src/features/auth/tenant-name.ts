import type { TenantMembership } from "@/domain/auth/api-session"
import type { LocalisedText } from "@/domain/roadmap/localised-text"

/**
 * A tenant's name as content in both languages (STY-103 D3): shown through
 * `ContentText`, the English marked as such where there is no Welsh.
 */
export function tenantName(membership: TenantMembership): LocalisedText {
  return { en: membership.nameEn, cy: membership.nameCy ?? "" }
}
