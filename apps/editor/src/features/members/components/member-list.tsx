import type { TFunction } from "i18next"
import { useMemo } from "react"
import { Trans, useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import type { Member, MemberManagement } from "@/domain/members/member"
import { roleName, shippedRole } from "@/features/auth/role-name"
import { formatDateAndTime } from "@/i18n/format-date-time"
import { TABLET_WIDTH, useMediaQuery } from "@/lib/use-media-query"
import { cn } from "@/lib/utils"

import { countRoles, roleCountsText } from "../role-counts"

export interface MemberListProps {
  members: readonly Member[]
  /**
   * Shows what only a member who may manage members sees: emails, last sign-in and a
   * disabled account (ADR-019 Option 9). Without it, names and roles alone.
   */
  manages: boolean
  /** The signed-in person, marked "(you)". */
  personId: string | undefined
  /** The page's title, which names the list. */
  labelledBy: string
  noPending?: boolean
}

/** Each shipped role's tag colour, as the agreed directory draws them (1B1). */
const roleBadgeVariants = {
  admin: "info",
  product_lead: "success",
  viewer: "neutral",
} as const

/**
 * The tenant's members, as the API orders them, under a count of members by role
 * (STY-178): a table from a tablet's width, with a last sign-in column for a member who
 * may manage members, and stacked cards on a phone (STY-113 D12, D18).
 */
export function MemberList({
  members,
  manages,
  personId,
  labelledBy,
  noPending = false,
}: MemberListProps) {
  const wide = useMediaQuery(TABLET_WIDTH)
  // The one privacy gate: below it, a member's `management` is shown wherever present.
  const shown = useMemo(
    () =>
      manages
        ? members
        : members.map((member) => ({ ...member, management: null })),
    [members, manages],
  )
  return (
    <div className="flex flex-col gap-4">
      <MemberSummary members={shown} noPending={noPending && manages} />
      {shown.length > 0 &&
        (wide ? (
          <MemberTable
            members={shown}
            manages={manages}
            personId={personId}
            labelledBy={labelledBy}
          />
        ) : (
          <MemberCards
            members={shown}
            personId={personId}
            labelledBy={labelledBy}
          />
        ))}
    </div>
  )
}

/** "6 members · 2 Admins, 3 Product leads, 1 Viewer" */
function MemberSummary({
  members,
  noPending,
}: {
  members: readonly Member[]
  noPending: boolean
}) {
  const { t } = useTranslation()
  const count = t("members.count", { count: members.length })
  return (
    <p className="text-muted-foreground">
      {members.length === 0 ? (
        <strong className="text-foreground">{count}</strong>
      ) : (
        <Trans
          i18nKey={noPending ? "members.noPending" : "members.summary"}
          values={{
            members: count,
            roles: roleCountsText(countRoles(members), t),
          }}
          components={{ strong: <strong className="text-foreground" /> }}
        />
      )}
    </p>
  )
}

const headerCellClasses = "border-b px-4 py-3 text-start font-bold"
const cellClasses = "border-b px-4 py-3 align-top"

function MemberTable({
  members,
  manages,
  personId,
  labelledBy,
}: MemberListProps) {
  const { t } = useTranslation()
  return (
    <table
      aria-labelledby={labelledBy}
      className="w-full border-collapse border bg-card text-card-foreground"
    >
      <thead>
        <tr>
          <th scope="col" className={headerCellClasses}>
            {t("members.columns.member")}
          </th>
          <th scope="col" className={headerCellClasses}>
            {t("members.columns.role")}
          </th>
          {manages && (
            <th scope="col" className={headerCellClasses}>
              {t("members.columns.lastSignIn")}
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {members.map((member) => (
          <tr key={member.personId}>
            <th
              scope="row"
              className={cn(cellClasses, "text-start font-normal")}
            >
              <MemberName member={member} you={member.personId === personId} />
              {member.management && (
                <MemberEmails management={member.management} />
              )}
            </th>
            <td className={cellClasses}>
              <RoleBadge role={member.role} />
            </td>
            {manages && (
              <td className={cn(cellClasses, "whitespace-nowrap")}>
                {member.management &&
                  lastSignInText(member.management, t, "column")}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function MemberCards({
  members,
  personId,
  labelledBy,
}: Omit<MemberListProps, "manages">) {
  const { t } = useTranslation()
  return (
    <ul aria-labelledby={labelledBy} className="flex flex-col gap-3">
      {members.map((member) => (
        <li
          key={member.personId}
          className="flex flex-col gap-2 border bg-card p-4 text-card-foreground"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <MemberName member={member} you={member.personId === personId} />
            <RoleBadge role={member.role} />
          </div>
          {member.management && (
            <div className="flex flex-col gap-0.5">
              <MemberEmails management={member.management} />
              <span className="text-body-xs text-muted-foreground">
                {lastSignInText(member.management, t, "card")}
              </span>
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

interface MemberNameProps {
  member: Member
  /** The member is the signed-in person. */
  you: boolean
}

/** A member's name, "(you)" for the signed-in person, and a disabled account's tag. */
function MemberName({ member, you }: MemberNameProps) {
  const { t } = useTranslation()
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="font-bold wrap-anywhere">
        {member.displayName}
        {you && (
          <>
            {" "}
            <span className="font-normal text-muted-foreground">
              {t("members.you")}
            </span>
          </>
        )}
      </span>
      {member.management?.disabled === true && (
        <Badge variant="warning">{t("members.disabled")}</Badge>
      )}
    </span>
  )
}

/** A member's latest-used email, and how many more they have (STY-113 D12). */
function MemberEmails({ management }: { management: MemberManagement }) {
  const { t } = useTranslation()
  const [email, ...more] = management.emails
  if (email === undefined) return null
  return (
    <span className="block text-body-xs wrap-anywhere text-muted-foreground">
      {email}
      {more.length > 0 && (
        <> {t("members.moreEmails", { extra: more.length })}</>
      )}
    </span>
  )
}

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

/** When a member last signed in, as a date: a column's alone, a card's in a sentence. */
function lastSignInText(
  { lastSignInAt }: MemberManagement,
  t: TFunction,
  form: "column" | "card",
): string {
  if (lastSignInAt === null) return t("members.notSignedIn")
  const { date } = formatDateAndTime(lastSignInAt, t)
  return form === "column" ? date : t("members.lastSignedIn", { date })
}
