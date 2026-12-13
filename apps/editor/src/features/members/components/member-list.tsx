import type { TFunction } from "i18next"
import { useMemo, useRef, useState } from "react"
import { Trans, useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { Member, MemberManagement } from "@/domain/members/member"
import { useSessionAction } from "@/features/auth/session-action"
import { formatDateAndTime } from "@/i18n/format-date-time"
import { TABLET_WIDTH, useMediaQuery } from "@/lib/use-media-query"
import { cn } from "@/lib/utils"

import type { AssignedRoadmaps } from "../assigned-roadmaps"
import { countRoles, roleCountsText } from "../role-counts"
import { AssignedRoadmapsCell } from "./assigned-roadmaps-cell"
import { RoleBadge } from "./role-badge"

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
  /**
   * Opens `Manage member` from a row's Manage button (STY-113 D6), shown only while
   * `manages`; `busy` while a change is saving.
   */
  onManage?: ((member: Member, opener: HTMLElement) => void) | undefined
  busy?: boolean
  /**
   * What each member's `Assigned roadmaps` shows (STY-182); without it, where the tenant
   * has no assignments to read, no such column or card section.
   */
  assignedRoadmaps?: ((member: Member) => AssignedRoadmaps) | undefined
  /**
   * The person may assign roadmaps and the tenant has some, so a member who leads none
   * yet stands out for them to act on (STY-169 D8, `1B1`).
   */
  cuesUnassigned?: boolean
}

/** A member's assigned roadmaps as a row or card shows them, and whether all show. */
interface RoadmapsShown {
  readonly of: (member: Member) => AssignedRoadmaps
  readonly expanded: (member: Member) => boolean
  readonly toggle: (member: Member) => void
  /** The member leads none yet, for the person to act on. */
  readonly cue: (member: Member) => boolean
}

/** A row or card's mark for a member who leads no roadmap yet (`1B1`). */
const cueClasses = "border-l-4 border-l-status-info-border"

/** The parts of a row or card, with the roadmaps shown in place of how to read them. */
type MemberRowsProps = Omit<
  MemberListProps,
  "assignedRoadmaps" | "cuesUnassigned"
> & {
  roadmaps: RoadmapsShown | undefined
}

/**
 * The tenant's members, as the API orders them, under a count of members by role
 * (STY-178): a table from a tablet's width, with the roadmaps each leads (STY-182), and a
 * last sign-in column for a member who may manage members, and stacked cards on a phone
 * (STY-113 D12, D18). Which members show all their roadmaps lasts while the list does,
 * across the two layouts; the page starts a new list for each tenant.
 */
export function MemberList({
  members,
  manages,
  personId,
  labelledBy,
  noPending = false,
  onManage,
  busy = false,
  assignedRoadmaps,
  cuesUnassigned = false,
}: MemberListProps) {
  const wide = useMediaQuery(TABLET_WIDTH)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set())
  const roadmaps: RoadmapsShown | undefined = assignedRoadmaps && {
    of: assignedRoadmaps,
    expanded: ({ personId }) => expanded.has(personId),
    toggle: ({ personId }) => {
      setExpanded((before) => {
        const after = new Set(before)
        if (!after.delete(personId)) after.add(personId)
        return after
      })
    },
    cue: (member) =>
      cuesUnassigned && assignedRoadmaps(member).kind === "notLeading",
  }
  const manage = manages ? onManage : undefined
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
            onManage={manage}
            busy={busy}
            roadmaps={roadmaps}
          />
        ) : (
          <MemberCards
            members={shown}
            personId={personId}
            labelledBy={labelledBy}
            onManage={manage}
            busy={busy}
            roadmaps={roadmaps}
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
  onManage,
  busy = false,
  roadmaps,
}: MemberRowsProps) {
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
          {roadmaps && (
            <th scope="col" className={headerCellClasses}>
              {t("members.columns.assignedRoadmaps")}
            </th>
          )}
          {manages && (
            <th scope="col" className={headerCellClasses}>
              {t("members.columns.lastSignIn")}
            </th>
          )}
          {onManage && (
            <th scope="col" className={headerCellClasses}>
              {t("members.columns.actions")}
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {members.map((member) => (
          <tr key={member.personId}>
            <th
              scope="row"
              className={cn(
                cellClasses,
                "text-start font-normal",
                roadmaps?.cue(member) && cueClasses,
              )}
            >
              <MemberName member={member} you={member.personId === personId} />
              {member.management && (
                <MemberEmails management={member.management} />
              )}
            </th>
            <td className={cellClasses}>
              <RoleBadge role={member.role} />
            </td>
            {roadmaps && (
              <td className={cellClasses}>
                <MemberRoadmapsCell member={member} roadmaps={roadmaps} />
              </td>
            )}
            {manages && (
              <td className={cn(cellClasses, "whitespace-nowrap")}>
                {member.management &&
                  lastSignInText(member.management, t, "column")}
              </td>
            )}
            {onManage && (
              <td className={cellClasses}>
                <ManageButton member={member} busy={busy} onManage={onManage} />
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
  onManage,
  busy = false,
  roadmaps,
}: Omit<MemberRowsProps, "manages">) {
  const { t } = useTranslation()
  return (
    <ul aria-labelledby={labelledBy} className="flex flex-col gap-3">
      {members.map((member) => (
        <li
          key={member.personId}
          className={cn(
            "flex flex-col gap-3 border bg-card p-4 text-card-foreground",
            roadmaps?.cue(member) && cueClasses,
          )}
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
          {roadmaps && (
            <dl className="flex flex-col gap-1.5">
              <dt className="text-body-xs font-bold text-muted-foreground">
                {t("members.columns.assignedRoadmaps")}
              </dt>
              <dd>
                <MemberRoadmapsCell member={member} roadmaps={roadmaps} />
              </dd>
            </dl>
          )}
          {onManage && (
            <ManageButton member={member} busy={busy} onManage={onManage} />
          )}
        </li>
      ))}
    </ul>
  )
}

/** A member's assigned roadmaps, in a row or on a card. */
function MemberRoadmapsCell({
  member,
  roadmaps,
}: {
  member: Member
  roadmaps: RoadmapsShown
}) {
  return (
    <AssignedRoadmapsCell
      assigned={roadmaps.of(member)}
      cue={roadmaps.cue(member)}
      name={member.displayName}
      expanded={roadmaps.expanded(member)}
      onToggle={() => {
        roadmaps.toggle(member)
      }}
    />
  )
}

/** A row's Manage button, named with the member for assistive technology. */
function ManageButton({
  member,
  busy,
  onManage,
}: {
  member: Member
  busy: boolean
  onManage: NonNullable<MemberListProps["onManage"]>
}) {
  const { t } = useTranslation()
  const openerRef = useRef<HTMLButtonElement>(null)
  const open = useSessionAction(() => {
    if (openerRef.current) onManage(member, openerRef.current)
  })
  return (
    <Button
      ref={openerRef}
      variant="secondary"
      size="sm"
      className="w-fit"
      disabled={busy}
      focusableWhenDisabled
      onClick={(event) => {
        open(event.currentTarget)
      }}
    >
      {t("members.manage.open")}{" "}
      <span className="sr-only">{member.displayName}</span>
    </Button>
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
