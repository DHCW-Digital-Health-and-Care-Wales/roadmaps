import type { TFunction } from "i18next"
import { useRef, useState } from "react"
import { Trans, useTranslation } from "react-i18next"

import { LinkedLabel } from "@/components/layout/linked-label"
import {
  LINKED_TARGET_CLASSES,
  type TargetLink,
} from "@/components/layout/linked-target"
import {
  ListCell,
  ListRowHeader,
  ListTable,
} from "@/components/layout/list-table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { Member, MemberManagement } from "@/domain/members/member"
import { useSessionAction } from "@/features/auth/session-action"
import { useLanguage } from "@/i18n"
import { formatDateAndTime } from "@/i18n/format-date-time"
import { hasRoomFor, useMeasure } from "@/lib/use-measure"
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
  /** The member the page's address names, by their `personId`, marked so (STY-327). */
  link?: TargetLink | null
}

/** A member's assigned roadmaps as a row or card shows them, and whether all show. */
interface RoadmapsShown {
  readonly of: (member: Member) => AssignedRoadmaps
  readonly expanded: (member: Member) => boolean
  readonly toggle: (member: Member) => void
  /** The member leads none yet, for the person to act on. */
  readonly cue: (member: Member) => boolean
}

/**
 * A row or card's mark: for the member the page's address names (STY-327), or else one who
 * leads no roadmap yet (`1B1`). Each is also said in words.
 */
function markClasses(linked: boolean, cued: boolean | undefined) {
  if (linked) return "border-l-4 border-l-status-success-border"
  return cued && "border-l-4 border-l-status-info-border"
}

/** What lets the page focus the row or card of the member its address names. */
function targetProps({ ref }: TargetLink, member: Member, t: TFunction) {
  return {
    ref,
    tabIndex: -1,
    "aria-label": t("common.linked.name", { name: member.displayName }),
  }
}

/**
 * `link`, whose focus passes from the row to the card that takes its place, or back, as a
 * change of role or of the window's width can swap them: in the commit that does, and no
 * later. The rest of the page moves too, so the browser brings the new one into view.
 */
function useFocusAcrossLayouts(link: TargetLink | null): TargetLink | null {
  const heldRef = useRef(false)
  if (!link) return null
  const ref = (element: HTMLElement) => {
    link.ref(element)
    if (heldRef.current && document.activeElement === document.body) {
      element.focus()
    }
    return () => {
      link.ref(null)
      heldRef.current = element === document.activeElement
      queueMicrotask(() => {
        heldRef.current = false
      })
    }
  }
  return { ...link, ref }
}

/**
 * Whether the page has room for the table of a member who may manage members, two columns
 * wider than others', with every tag on one line (DEF-083). Welsh tags are longer.
 */
const hasRoomForManagedTable = {
  en: (page: HTMLElement) => hasRoomFor(page, 48),
  cy: (page: HTMLElement) => hasRoomFor(page, 56),
}

/** The parts of a row or card, with the roadmaps shown in place of how to read them. */
type MemberRowsProps = Omit<
  MemberListProps,
  "assignedRoadmaps" | "cuesUnassigned" | "link"
> & {
  roadmaps: RoadmapsShown | undefined
  link: TargetLink | null
}

/**
 * The tenant's members, as the API orders them, under a count of members by role
 * (STY-178), with the roadmaps each leads (STY-182): a table from a tablet's width, or for
 * a member who may manage members, whose table has a last sign-in column too, wherever it
 * has room (DEF-083), and stacked cards elsewhere (STY-113 D12, D18). Which members show
 * all their roadmaps lasts while the list does, across the two layouts; the page starts a
 * new list for each tenant.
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
  link: target = null,
}: MemberListProps) {
  const link = useFocusAcrossLayouts(target)
  const listRef = useRef<HTMLDivElement>(null)
  const roomToManage = useMeasure(
    listRef,
    "",
    hasRoomForManagedTable[useLanguage()],
    false,
  )
  const tablet = useMediaQuery(TABLET_WIDTH)
  const wide = manages ? roomToManage : tablet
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
  const shown = manages
    ? members
    : members.map((member) => ({ ...member, management: null }))
  return (
    <div ref={listRef} className="flex flex-col gap-4">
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
            link={link}
          />
        ) : (
          <MemberCards
            members={shown}
            personId={personId}
            labelledBy={labelledBy}
            onManage={manage}
            busy={busy}
            roadmaps={roadmaps}
            link={link}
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

function MemberTable({
  members,
  manages,
  personId,
  labelledBy,
  onManage,
  busy = false,
  roadmaps,
  link,
}: MemberRowsProps) {
  const { t } = useTranslation()
  return (
    <ListTable
      labelledBy={labelledBy}
      columns={[
        t("members.columns.member"),
        t("members.columns.role"),
        ...(roadmaps ? [t("members.columns.assignedRoadmaps")] : []),
        ...(manages ? [t("members.columns.lastSignIn")] : []),
        ...(onManage ? [t("members.columns.actions")] : []),
      ]}
    >
      {members.map((member) => {
        const linked = link?.key === member.personId ? link : null
        return (
          <tr
            key={member.personId}
            className={cn(linked && LINKED_TARGET_CLASSES)}
            {...(linked && targetProps(linked, member, t))}
          >
            <ListRowHeader
              className={cn(
                markClasses(linked !== null, roadmaps?.cue(member)),
              )}
            >
              <MemberName
                member={member}
                you={member.personId === personId}
                linked={linked !== null}
              />
              {member.management && (
                <MemberEmails management={member.management} />
              )}
            </ListRowHeader>
            <ListCell>
              <RoleBadge role={member.role} />
            </ListCell>
            {roadmaps && (
              <ListCell>
                <MemberRoadmapsCell member={member} roadmaps={roadmaps} />
              </ListCell>
            )}
            {manages && (
              <ListCell className="whitespace-nowrap">
                {member.management &&
                  lastSignInText(member.management, t, "column")}
              </ListCell>
            )}
            {onManage && (
              <ListCell>
                <ManageButton member={member} busy={busy} onManage={onManage} />
              </ListCell>
            )}
          </tr>
        )
      })}
    </ListTable>
  )
}

function MemberCards({
  members,
  personId,
  labelledBy,
  onManage,
  busy = false,
  roadmaps,
  link,
}: Omit<MemberRowsProps, "manages">) {
  const { t } = useTranslation()
  return (
    <ul aria-labelledby={labelledBy} className="flex flex-col gap-3">
      {members.map((member) => {
        const linked = link?.key === member.personId ? link : null
        return (
          <li
            key={member.personId}
            className={cn(
              "flex flex-col gap-3 border bg-card p-4 text-card-foreground",
              linked && LINKED_TARGET_CLASSES,
              markClasses(linked !== null, roadmaps?.cue(member)),
            )}
            {...(linked && targetProps(linked, member, t))}
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <MemberName
                member={member}
                you={member.personId === personId}
                linked={linked !== null}
              />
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
        )
      })}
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
  /** The member is the one the page's address names. */
  linked: boolean
}

/**
 * A member's name, "(you)" for the signed-in person, a disabled account's tag and the mark of
 * the one the page's address names.
 */
function MemberName({ member, you, linked }: MemberNameProps) {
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
      {linked && <LinkedLabel />}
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
