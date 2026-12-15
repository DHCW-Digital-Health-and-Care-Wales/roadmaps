<script lang="ts" module>
  import type { CreateQueryResult } from "@tanstack/svelte-query"

  import type { TenantMembership } from "@/domain/auth/api-session"
  import type { MemberRole } from "@/domain/members/invitation"
  import type { Member } from "@/domain/members/member"
  import type { Roadmap } from "@/domain/roadmap/roadmap"

  import type { MemberRoadmaps } from "../use-member-roadmaps.svelte.ts"
  import type { MemberProblem } from "../use-member-write.svelte.ts"
  import type { AccessSave } from "./use-member-changes.svelte.ts"

  export interface ManageMemberPanelProps {
    tenant: TenantMembership
    member: Member
    /** Every listed member, for the sole-Admin guard. */
    members: readonly Member[]
    roles: CreateQueryResult<MemberRole[]>
    /** The tenant's assignments and roadmaps, and whether the person may assign them. */
    memberRoadmaps: MemberRoadmaps
    /** The member is the signed-in person. */
    self: boolean
    /** The session is live: an expired one hides the member's emails (STY-178). */
    connected: boolean
    busy: boolean
    problem: MemberProblem | undefined
    onSave: (save: AccessSave) => void
    /** Clears a problem once the role or a roadmap chosen changes. */
    onEdit: () => void
    onRemove: () => void
    onClose: () => void
    finalFocus: () => HTMLElement | boolean
  }
</script>

<script lang="ts">
  import { untrack } from "svelte"

  import {
    Alert,
    AlertContent,
    AlertDescription,
    AlertTitle,
  } from "@/components/ui/alert"
  import { Badge } from "@/components/ui/badge"
  import { Button } from "@/components/ui/button"
  import {
    Dialog,
    DialogBody,
    DialogClose,
    DialogContent,
    DialogFooter,
    DialogForm,
    DialogHeader,
    DialogTitle,
  } from "@/components/ui/dialog"
  import { Skeleton } from "@/components/ui/skeleton"
  import { locationsForPerson } from "@/domain/assignments/roadmap-assignments"
  import { soleEnabledAdmin } from "@/domain/members/member-changes"
  import { roleName } from "@/features/auth/role-name"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import ContentText from "@/features/roadmaps/components/content-text.svelte"
  import { Trans, useLanguage, useTranslation } from "@/i18n"
  import { formatDateAndTime } from "@/i18n/format-date-time"

  import {
    assignmentChanges,
    isSelected,
    leftWithoutLeads,
    roadmapAccess,
    selectedCount,
    type RoadmapAccess,
  } from "../assignment-draft"
  import AssignedRoadmapsChecklist from "./assigned-roadmaps-checklist.svelte"
  import AssignmentsAlert from "./assignments-alert.svelte"
  import ListLoadError from "./list-load-error.svelte"
  import MemberRoadmapsSection from "./member-roadmaps-section.svelte"
  import RoleChangeWarnings from "./role-change-warnings.svelte"
  import RolePicker from "./role-picker.svelte"
  import UnassignRoadmapsQuestion from "./unassign-roadmaps-question.svelte"
  import { useAccessDraft } from "./use-access-draft.svelte.ts"

  const NO_LOCATIONS: ReadonlySet<string> = new Set()

  /** Whether `a` and `b` name the same roadmaps, in the same order. */
  function sameRoadmaps(a: readonly Roadmap[], b: readonly Roadmap[]) {
    return (
      a.length === b.length && a.every((roadmap, i) => roadmap.id === b[i]?.id)
    )
  }

  /**
   * `Manage member` (STY-113 D6 `1B2`, `1C2`, D14): a right-hand panel, a bottom sheet on a
   * phone, with the member's emails and last sign-in, their role, what changing it does,
   * the roadmaps they lead (STY-169), and a way to remove them. The only enabled Admin's
   * role and removal are guarded, with the reason beside them. Pointer clicks outside
   * never close it; Cancel, × and Escape do, without asking (D18), unless saving.
   *
   * To a person who may manage assignments, and whom the API lists who may be assigned,
   * the role chosen offers a checklist of the roadmaps, or says why not (STY-169 D10).
   * `Save changes` stays disabled until something changed, and while the checklist's reads
   * load; it asks before unassigning a roadmap (D6), a question that closes if what it asks
   * about changes under it. A save whose role change landed holds that role as the
   * member's, so another Admin's change back shows as a change meanwhile (D7).
   */
  const {
    tenant,
    member,
    members,
    roles,
    memberRoadmaps,
    self,
    connected,
    busy,
    problem,
    onSave,
    onEdit,
    onRemove,
    onClose,
    finalFocus,
  }: ManageMemberPanelProps = $props()

  const translation = useTranslation()
  const language = useLanguage()
  const guardId = $props.id()

  let saveButton = $state<HTMLButtonElement | null>(null)
  /** The roadmaps the Unassign question asks about, while it shows. */
  let asked = $state.raw<readonly Roadmap[] | null>(null)
  let asking = $state(false)

  const assignments = $derived(memberRoadmaps.assignments)
  const baseline = $derived(
    assignments
      ? locationsForPerson(assignments, member.personId)
      : NO_LOCATIONS,
  )
  const draft = useAccessDraft(
    () => member,
    () => baseline,
  )

  let seenProblem: MemberProblem | undefined = untrack(() => problem)
  $effect.pre(() => {
    if (problem !== seenProblem) {
      seenProblem = problem
      if (typeof problem === "object" && problem.role) {
        draft.roleSaved(problem.role.id)
      }
    }
  })

  const from = $derived(roles.data?.find((role) => role.id === member.role.id))
  const chosen = $derived(
    roles.data?.find((role) => role.id === draft.selected),
  )
  const guarded = $derived(soleEnabledAdmin(members, member.personId))
  const assignable = $derived(assignments?.assignableMembers)
  // Who may be assigned, read, gives what the role offers; the person may manage none.
  const roadmaps = $derived(
    memberRoadmaps.managesAssignments && assignable && memberRoadmaps.roadmaps
      ? memberRoadmaps.roadmaps
      : undefined,
  )
  const offers = $derived<RoadmapAccess | undefined>(
    roadmaps && assignable
      ? roadmapAccess({ role: chosen, member, assignable, self })
      : undefined,
  )
  const changes = $derived(
    roadmaps && offers === "checklist"
      ? assignmentChanges(baseline, draft.toggles, roadmaps, language.current)
      : { assign: [] as Roadmap[], unassign: [] as Roadmap[] },
  )
  const dirty = $derived(
    draft.roleChanged || changes.assign.length + changes.unassign.length > 0,
  )
  // A role that may lead roadmaps saves once they are read (D11).
  const waiting = $derived(
    memberRoadmaps.managesAssignments &&
      roadmaps === undefined &&
      memberRoadmaps.loading &&
      (chosen?.permissions.includes("roadmaps:edit") ?? true),
  )
  const asks = $derived(asked !== null && sameRoadmaps(asked, changes.unassign))
  const management = $derived(connected ? member.management : null)

  function send() {
    onSave({
      role: draft.roleChanged && chosen ? chosen : null,
      from,
      assign: changes.assign,
      unassign: changes.unassign,
    })
  }

  const save = useSessionAction(() => {
    if (busy || !dirty || waiting) return
    if (changes.unassign.length === 0) send()
    else {
      asked = changes.unassign
      asking = true
    }
  })
  const remove = useSessionAction(() => {
    onRemove()
  })
</script>

<Dialog
  open
  disablePointerDismissal
  onOpenChange={(next: boolean) => {
    if (!next && !busy) onClose()
  }}
>
  <DialogContent
    position="right"
    {finalFocus}
    closeLabel={translation.t("common.close")}
    closeDisabled={busy}
  >
    <DialogHeader>
      <DialogTitle class="wrap-anywhere">
        {self ? `${member.displayName} ` : member.displayName}{#if self}<span
            class="font-normal text-muted-foreground"
          >
            {translation.t("members.you")}
          </span>{/if}
      </DialogTitle>
      {#if management}
        <div
          class="flex flex-col gap-1 text-body-xs wrap-anywhere text-muted-foreground"
        >
          {#if management.disabled}
            <Badge variant="warning" class="w-fit">
              {translation.t("members.disabled")}
            </Badge>
          {/if}
          <ul>
            {#each management.emails as email (email)}
              <li>{email}</li>
            {/each}
          </ul>
          <p>
            {management.lastSignInAt === null
              ? translation.t("members.notSignedIn")
              : translation.t("members.lastSignedIn", {
                  date: formatDateAndTime(
                    management.lastSignInAt,
                    translation.t,
                  ).date,
                })}
          </p>
          {#if management.disabled}
            <p>{translation.t("members.manage.disabledNote")}</p>
          {/if}
        </div>
      {/if}
    </DialogHeader>
    <DialogForm
      novalidate
      onsubmit={(event: SubmitEvent) => {
        event.preventDefault()
        save(event.submitter)
      }}
    >
      <DialogBody>
        {#if typeof problem === "string" && problem !== "lastAdmin"}
          <Alert variant="destructive">
            <AlertContent>
              <AlertDescription>
                {translation.t(`members.manage.${problem}`)}
              </AlertDescription>
            </AlertContent>
          </Alert>
        {/if}
        {#if typeof problem === "object"}
          <AssignmentsAlert {problem} name={member.displayName} />
        {/if}
        {#if draft.meanwhile}
          <Alert variant="warning">
            <AlertContent>
              <AlertDescription>
                {translation.t("members.manage.roleChangedMeanwhile", {
                  name: member.displayName,
                  role: roleName(draft.meanwhile, translation.t),
                })}
              </AlertDescription>
            </AlertContent>
          </Alert>
        {/if}
        {#if guarded}
          <Alert variant="warning" id={guardId}>
            <AlertContent>
              <AlertTitle>
                {self
                  ? translation.t("members.manage.soleAdmin.titleSelf")
                  : translation.t("members.manage.soleAdmin.title", {
                      name: member.displayName,
                    })}
              </AlertTitle>
              <AlertDescription>
                <Trans
                  i18nKey={self
                    ? "members.manage.soleAdmin.descriptionSelf"
                    : "members.manage.soleAdmin.description"}
                >
                  {#snippet organisation()}
                    <ContentText value={tenant.name} />
                  {/snippet}
                </Trans>
              </AlertDescription>
            </AlertContent>
          </Alert>
        {/if}
        {#if roles.isPending}
          <div role="status">
            <span class="sr-only">
              {translation.t("members.manage.rolesLoading")}
            </span>
            <Skeleton class="h-48 w-full" />
          </div>
        {:else if roles.isError}
          <ListLoadError
            title={translation.t("members.invite.rolesFailed")}
            retry={() => {
              void roles.refetch()
            }}
            busy={roles.isFetching}
          />
        {:else if roles.data}
          <RolePicker
            roles={roles.data}
            selected={draft.selected}
            onChange={(roleId: string) => {
              draft.chooseRole(roleId)
              onEdit()
            }}
            disabled={busy}
            guardedBy={guarded ? guardId : undefined}
          />
        {/if}
        {#if from && chosen && chosen.id !== from.id}
          <RoleChangeWarnings
            name={member.displayName}
            {from}
            to={chosen}
            {self}
            assignments={assignments ? baseline.size : undefined}
          />
        {/if}
        {#if memberRoadmaps.managesAssignments}
          <MemberRoadmapsSection
            {memberRoadmaps}
            {offers}
            name={self ? null : member.displayName}
          >
            {#snippet checklist()}
              {#if roadmaps}
                <AssignedRoadmapsChecklist
                  {roadmaps}
                  isSelected={(roadmap: Roadmap) =>
                    isSelected(baseline, draft.toggles, roadmap)}
                  selected={selectedCount(baseline, draft.toggles, roadmaps)}
                  onToggle={(roadmap: Roadmap, checked: boolean) => {
                    draft.toggle(roadmap, checked)
                    onEdit()
                  }}
                  name={self ? null : member.displayName}
                  disabled={busy}
                />
              {/if}
            {/snippet}
          </MemberRoadmapsSection>
        {/if}
        <section
          aria-labelledby={`${guardId}-remove`}
          class="mt-2 flex flex-col items-start gap-2 border-t pt-4"
        >
          <h3 id={`${guardId}-remove`} class="font-bold">
            {translation.t("members.manage.removeHeading")}
          </h3>
          <p class="text-body-xs text-muted-foreground">
            <Trans
              i18nKey={self
                ? "members.manage.removeHintSelf"
                : "members.manage.removeHint"}
              values={{ name: member.displayName }}
            >
              {#snippet organisation()}
                <ContentText value={tenant.name} />
              {/snippet}
            </Trans>
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={guarded || busy}
            focusableWhenDisabled
            aria-describedby={guarded ? guardId : undefined}
            onclick={(
              event: MouseEvent & {
                currentTarget: EventTarget & HTMLButtonElement
              },
            ) => {
              if (!guarded) remove(event.currentTarget)
            }}
          >
            {translation.t("members.manage.remove")}
          </Button>
        </section>
      </DialogBody>
      <DialogFooter>
        <Button
          bind:ref={saveButton}
          type="submit"
          disabled={busy || !dirty || waiting}
          focusableWhenDisabled
          aria-busy={busy}
        >
          {translation.t(
            busy ? "members.manage.saving" : "members.manage.save",
          )}
        </Button>
        <DialogClose disabled={busy}>
          {translation.t("common.cancel")}
        </DialogClose>
      </DialogFooter>
    </DialogForm>
    {#if asked && assignments}
      <UnassignRoadmapsQuestion
        open={asking && asks}
        name={member.displayName}
        roadmaps={asked}
        leaderless={leftWithoutLeads(assignments, asked, member.personId)}
        onConfirm={() => {
          asking = false
          if (asks) send()
        }}
        onClose={() => {
          asking = false
        }}
        onClosed={() => {
          asking = false
          asked = null
        }}
        returnTo={() => saveButton}
      />
    {/if}
  </DialogContent>
</Dialog>
