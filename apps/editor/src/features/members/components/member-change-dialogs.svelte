<script lang="ts" module>
  import type { CreateQueryResult } from "@tanstack/svelte-query"

  import type { TenantMembership } from "@/domain/auth/api-session"
  import type { MemberRole } from "@/domain/members/invitation"
  import type { Member } from "@/domain/members/member"

  import type { MemberRoadmaps } from "../use-member-roadmaps.svelte.ts"
  import type {
    AccessSave,
    MemberChanges,
  } from "./use-member-changes.svelte.ts"

  export interface MemberChangeDialogsProps {
    changes: MemberChanges
    tenant: TenantMembership
    members: readonly Member[]
    roles: CreateQueryResult<MemberRole[]>
    memberRoadmaps: MemberRoadmaps
    connected: boolean
    personId: string | undefined
  }
</script>

<script lang="ts">
  import type { TFunction } from "i18next"

  import ContentText from "@/features/roadmaps/components/content-text.svelte"
  import { useChangedRoadmapCount } from "@/features/roadmaps/editing/pending-changes-context.svelte.ts"
  import { Trans, useTranslation } from "@/i18n"

  import type { MemberProblem } from "../use-member-write.svelte.ts"
  import ManageMemberPanel from "./manage-member-panel.svelte"
  import MemberChangeQuestion from "./member-change-question.svelte"

  /** What a question says of `problem`, which it alone shows: a failure, or an ended session. */
  function problemText(
    problem: MemberProblem | undefined,
    failed: "members.remove.failed" | "members.revoke.failed",
    t: TFunction,
  ): string | undefined {
    if (problem === "failed") return t(failed)
    if (problem === "interrupted") return t("members.manage.interrupted")
    return undefined
  }

  const {
    changes,
    tenant,
    members,
    roles,
    memberRoadmaps,
    connected,
    personId,
  }: MemberChangeDialogsProps = $props()

  const translation = useTranslation()
  const changed = useChangedRoadmapCount()
</script>

{#if changes.open?.kind === "manage"}
  {@const target = changes.open.member}
  <ManageMemberPanel
    {tenant}
    member={changes.current(target)}
    {members}
    {roles}
    {memberRoadmaps}
    self={target.personId === personId}
    {connected}
    busy={changes.busy}
    problem={changes.problem}
    onSave={(save: AccessSave) => {
      changes.submit({
        kind: "access",
        member: changes.current(target),
        ...save,
      })
    }}
    onEdit={changes.resetProblem}
    onRemove={() => {
      changes.openRemove(target)
    }}
    onClose={changes.close}
    finalFocus={changes.returnFocus}
  />
{:else if changes.open?.kind === "remove"}
  {@const target = changes.current(changes.open.member)}
  {@const self = changes.open.member.personId === personId}
  <MemberChangeQuestion
    busy={changes.busy}
    problem={problemText(
      changes.problem,
      "members.remove.failed",
      translation.t,
    )}
    confirm={translation.t(
      self ? "members.remove.confirmSelf" : "members.manage.remove",
    )}
    onConfirm={() => {
      changes.submit({ kind: "remove", member: target })
    }}
    onClose={changes.close}
    finalFocus={changes.returnFocus}
  >
    {#snippet title()}
      <Trans
        i18nKey={self ? "members.remove.titleSelf" : "members.remove.title"}
        values={{ name: target.displayName }}
      >
        {#snippet organisation()}
          <ContentText value={tenant.name} />
        {/snippet}
      </Trans>
    {/snippet}
    {#snippet description()}
      <span>
        <Trans
          i18nKey={self
            ? "members.remove.descriptionSelf"
            : "members.remove.description"}
        >
          {#snippet organisation()}
            <ContentText value={tenant.name} />
          {/snippet}
        </Trans>
      </span>
      {#if self && changed.current > 0}
        <span>
          {translation.t("members.remove.discards", { count: changed.current })}
        </span>
      {/if}
    {/snippet}
  </MemberChangeQuestion>
{:else if changes.open?.kind === "revoke"}
  {@const invitation = changes.open.invitation}
  <MemberChangeQuestion
    title={translation.t("members.revoke.title", { email: invitation.email })}
    description={translation.t("members.revoke.description", {
      email: invitation.email,
    })}
    confirm={translation.t("members.revoke.confirm")}
    busy={changes.busy}
    problem={problemText(
      changes.problem,
      "members.revoke.failed",
      translation.t,
    )}
    onConfirm={() => {
      changes.submit({ kind: "revoke", invitation })
    }}
    onClose={changes.close}
    finalFocus={changes.returnFocus}
  />
{:else if changes.open?.kind === "lastAdmin"}
  <MemberChangeQuestion
    title={translation.t("members.lastAdmin.title")}
    onClose={changes.close}
    finalFocus={changes.returnFocus}
  >
    {#snippet description()}
      <Trans i18nKey="members.lastAdmin.description">
        {#snippet organisation()}
          <ContentText value={tenant.name} />
        {/snippet}
      </Trans>
    {/snippet}
  </MemberChangeQuestion>
{/if}
