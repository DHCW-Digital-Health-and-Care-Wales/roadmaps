<script lang="ts" module>
  import type { Member } from "@/domain/members/member"

  import type { AssignedRoadmaps } from "../assigned-roadmaps"

  /** A member's assigned roadmaps as a row or card shows them, and whether all show. */
  interface RoadmapsShown {
    readonly of: (member: Member) => AssignedRoadmaps
    readonly expanded: (member: Member) => boolean
    readonly toggle: (member: Member) => void
    /** The member leads none yet, for the person to act on. */
    readonly cue: (member: Member) => boolean
  }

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
    noPending?: boolean | undefined
    /**
     * Opens `Manage member` from a row's Manage button (STY-113 D6), shown only while
     * `manages`; `busy` while a change is saving.
     */
    onManage?: ((member: Member, opener: HTMLElement) => void) | undefined
    busy?: boolean | undefined
    /**
     * What each member's `Assigned roadmaps` shows (STY-182); without it, where the tenant
     * has no assignments to read, no such column or card section.
     */
    assignedRoadmaps?: ((member: Member) => AssignedRoadmaps) | undefined
    /**
     * The person may assign roadmaps and the tenant has some, so a member who leads none
     * yet stands out for them to act on (STY-169 D8, `1B1`).
     */
    cuesUnassigned?: boolean | undefined
  }
</script>

<script lang="ts">
  import type { TFunction } from "i18next"
  import { MediaQuery, SvelteSet } from "svelte/reactivity"

  import { Badge } from "@/components/ui/badge"
  import { Button } from "@/components/ui/button"
  import type { MemberManagement } from "@/domain/members/member"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { Trans, useTranslation } from "@/i18n"
  import { formatDateAndTime } from "@/i18n/format-date-time"
  import { TABLET_WIDTH } from "@/lib/media-queries"
  import { cn } from "@/lib/utils"

  import { countRoles, roleCountsText } from "../role-counts"
  import AssignedRoadmapsCell from "./assigned-roadmaps-cell.svelte"
  import RoleBadge from "./role-badge.svelte"

  /** A row or card's mark for a member who leads no roadmap yet (`1B1`). */
  const cueClasses = "border-l-4 border-l-status-info-border"
  const headerCellClasses = "border-b px-4 py-3 text-start font-bold"
  const cellClasses = "border-b px-4 py-3 align-top"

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

  /**
   * The tenant's members, as the API orders them, under a count of members by role
   * (STY-178): a table from a tablet's width, with the roadmaps each leads (STY-182), and a
   * last sign-in column for a member who may manage members, and stacked cards on a phone
   * (STY-113 D12, D18). Which members show all their roadmaps lasts while the list does,
   * across the two layouts; the page starts a new list for each tenant.
   */
  const {
    members,
    manages,
    personId,
    labelledBy,
    noPending = false,
    onManage,
    busy = false,
    assignedRoadmaps,
    cuesUnassigned = false,
  }: MemberListProps = $props()

  const translation = useTranslation()
  const wide = new MediaQuery(TABLET_WIDTH)
  const expanded = new SvelteSet<string>()

  const roadmaps: RoadmapsShown | undefined = $derived(
    assignedRoadmaps
      ? {
          of: assignedRoadmaps,
          expanded: (member: Member) => expanded.has(member.personId),
          toggle: (member: Member) => {
            if (!expanded.delete(member.personId)) {
              expanded.add(member.personId)
            }
          },
          cue: (member: Member) =>
            cuesUnassigned && assignedRoadmaps(member).kind === "notLeading",
        }
      : undefined,
  )
  const manage = $derived(manages ? onManage : undefined)
  // The one privacy gate: below it, a member's `management` is shown wherever present.
  const shown = $derived(
    manages
      ? members
      : members.map((member) => ({ ...member, management: null })),
  )
  const count = $derived(
    translation.t("members.count", { count: shown.length }),
  )

  let pendingManage: (() => void) | null = null
  const runManage = useSessionAction(() => {
    pendingManage?.()
  })

  function openManage(
    member: Member,
    handler: NonNullable<MemberListProps["onManage"]>,
    opener: HTMLElement,
  ) {
    pendingManage = () => {
      handler(member, opener)
    }
    runManage(opener)
  }
</script>

{#snippet memberName(member: Member, you: boolean)}
  <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
    <span class="font-bold wrap-anywhere">
      {you ? `${member.displayName} ` : member.displayName}{#if you}<span
          class="font-normal text-muted-foreground"
        >
          {translation.t("members.you")}
        </span>{/if}
    </span>{#if member.management?.disabled === true}<Badge variant="warning">
        {translation.t("members.disabled")}
      </Badge>{/if}
  </span>
{/snippet}

{#snippet memberEmails(management: MemberManagement)}
  {@const [email, ...more] = management.emails}
  {#if email !== undefined}<span
      class="block text-body-xs wrap-anywhere text-muted-foreground"
    >
      {email}{#if more.length > 0}{` ${translation.t("members.moreEmails", {
          extra: more.length,
        })}`}{/if}
    </span>{/if}
{/snippet}

{#snippet memberRoadmapsCell(member: Member, shownRoadmaps: RoadmapsShown)}
  <AssignedRoadmapsCell
    assigned={shownRoadmaps.of(member)}
    cue={shownRoadmaps.cue(member)}
    name={member.displayName}
    expanded={shownRoadmaps.expanded(member)}
    onToggle={() => {
      shownRoadmaps.toggle(member)
    }}
  />
{/snippet}

{#snippet memberCardHeader(member: Member)}
  <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
    {@render memberName(member, member.personId === personId)}<RoleBadge
      role={member.role}
    />
  </div>
{/snippet}

{#snippet manageButton(
  member: Member,
  handler: NonNullable<MemberListProps["onManage"]>,
)}
  <Button
    variant="secondary"
    size="sm"
    class="w-fit"
    disabled={busy}
    focusableWhenDisabled
    onclick={(
      event: MouseEvent & { currentTarget: EventTarget & HTMLButtonElement },
    ) => {
      openManage(member, handler, event.currentTarget)
    }}
  >
    {translation.t("members.manage.open")}
    <span class="sr-only">{member.displayName}</span>
  </Button>
{/snippet}

<div class="flex flex-col gap-4">
  <p class="text-muted-foreground">
    {#if shown.length === 0}
      <strong class="text-foreground">{count}</strong>
    {:else}
      <Trans
        i18nKey={noPending && manages ? "members.noPending" : "members.summary"}
        values={{
          members: count,
          roles: roleCountsText(countRoles(shown), translation.t),
        }}
      >
        {#snippet strong(text)}
          <strong class="text-foreground">{text}</strong>
        {/snippet}
      </Trans>
    {/if}
  </p>
  {#if shown.length > 0}
    {#if wide.current}
      <table
        aria-labelledby={labelledBy}
        class="w-full border-collapse border bg-card text-card-foreground"
      >
        <thead>
          <tr>
            <th scope="col" class={headerCellClasses}>
              {translation.t("members.columns.member")}
            </th>
            <th scope="col" class={headerCellClasses}>
              {translation.t("members.columns.role")}
            </th>
            {#if roadmaps}
              <th scope="col" class={headerCellClasses}>
                {translation.t("members.columns.assignedRoadmaps")}
              </th>
            {/if}
            {#if manages}
              <th scope="col" class={headerCellClasses}>
                {translation.t("members.columns.lastSignIn")}
              </th>
            {/if}
            {#if manage}
              <th scope="col" class={headerCellClasses}>
                {translation.t("members.columns.actions")}
              </th>
            {/if}
          </tr>
        </thead>
        <tbody>
          {#each shown as member (member.personId)}
            <tr>
              <th
                scope="row"
                class={cn(
                  cellClasses,
                  "text-start font-normal",
                  roadmaps?.cue(member) && cueClasses,
                )}
              >
                {@render memberName(
                  member,
                  member.personId === personId,
                )}{#if member.management}{@render memberEmails(
                    member.management,
                  )}{/if}
              </th>
              <td class={cellClasses}><RoleBadge role={member.role} /></td>
              {#if roadmaps}
                <td class={cellClasses}>
                  {@render memberRoadmapsCell(member, roadmaps)}
                </td>
              {/if}
              {#if manages}
                <td class={cn(cellClasses, "whitespace-nowrap")}>
                  {#if member.management}{lastSignInText(
                      member.management,
                      translation.t,
                      "column",
                    )}{/if}
                </td>
              {/if}
              {#if manage}
                <td class={cellClasses}>
                  {@render manageButton(member, manage)}
                </td>
              {/if}
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <ul aria-labelledby={labelledBy} class="flex flex-col gap-3">
        {#each shown as member (member.personId)}
          <li
            class={cn(
              "flex flex-col gap-3 border bg-card p-4 text-card-foreground",
              roadmaps?.cue(member) && cueClasses,
            )}
          >
            {@render memberCardHeader(member)}{#if member.management}<div
                class="flex flex-col gap-0.5"
              >
                {@render memberEmails(member.management)}<span
                  class="text-body-xs text-muted-foreground"
                >
                  {lastSignInText(member.management, translation.t, "card")}
                </span>
                <!-- prettier-ignore -->
              </div>{/if}{#if roadmaps}<dl class="flex flex-col gap-1.5"><dt class="text-body-xs font-bold text-muted-foreground">{translation.t("members.columns.assignedRoadmaps")}</dt><dd>{@render memberRoadmapsCell(member, roadmaps)}</dd></dl>{/if}{#if manage}{@render manageButton(
                member,
                manage,
              )}{/if}
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</div>
