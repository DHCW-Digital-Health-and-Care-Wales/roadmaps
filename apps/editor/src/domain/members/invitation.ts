import type {
  Permission,
  SignInProvider,
  TenantMembership,
} from "@/domain/auth/api-session"

export type MemberRole = TenantMembership["role"] & {
  readonly permissions: readonly Permission[]
}

export interface NewInvitation {
  readonly email: string
  readonly provider: SignInProvider
  readonly roleId: string
}

/** The API lists pending and recently expired invitations only, with no link. */
export interface Invitation {
  readonly id: string
  readonly email: string
  readonly roleId: string
  readonly invitedByKind: "person" | "platform_job"
  readonly invitedByDisplayName: string | null
  readonly status: "pending" | "expired"
  /** Epoch ms. */
  readonly expiresAt: number
}

/** A replay may describe an invitation that has since been redeemed or revoked. */
export interface IssuedInvitation {
  readonly status: "issued"
  readonly invitation: Pick<
    Invitation,
    "id" | "email" | "roleId" | "expiresAt"
  > & {
    readonly status: Invitation["status"] | "redeemed" | "revoked"
  }
  /** Only the first answer carries the link. */
  readonly token: string | null
}

export type InvitationOutcome =
  | IssuedInvitation
  | {
      readonly status:
        | "unconfirmed"
        | "alreadyPending"
        | "limit"
        | "notPending"
        | "domain"
        | "providerDisabled"
        | "roleMissing"
    }

const ATOM = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/i
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i

/** Match the API's ASCII dot-atom and DNS rules before folding case (STY-110 D9). */
export function invitationEmail(
  raw: string,
  allowedDomains: readonly string[],
): { email: string } | { error: "invalid" | "domain" } {
  const address = raw.trim()
  const [local, domain, extra] = address.split("@")
  if (
    !local ||
    !domain ||
    extra !== undefined ||
    local.length > 64 ||
    domain.length > 253 ||
    !local.split(".").every((part) => ATOM.test(part)) ||
    !domain.includes(".") ||
    !domain.split(".").every((label) => LABEL.test(label))
  ) {
    return { error: "invalid" }
  }
  const lower = domain.toLowerCase()
  if (
    allowedDomains.length &&
    !allowedDomains.some((allowed) =>
      allowed.startsWith("*.")
        ? lower.endsWith(allowed.slice(1))
        : lower === allowed,
    )
  ) {
    return { error: "domain" }
  }
  return { email: address.toLowerCase() }
}

/**
 * What revoking an invitation came to: revoked, no confirmed answer, or no longer
 * pending (redeemed or revoked meanwhile).
 */
export interface RevokeOutcome {
  readonly status: "revoked" | "unconfirmed" | "notPending"
}
