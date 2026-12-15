<script lang="ts" module>
  import type { AssignmentsProblem } from "../assignment-writes"

  export interface AssignmentsAlertProps {
    problem: AssignmentsProblem
    name: string
  }
</script>

<script lang="ts">
  import type { ParseKeys } from "i18next"

  import {
    Alert,
    AlertContent,
    AlertDescription,
    AlertTitle,
  } from "@/components/ui/alert"
  import type { Roadmap } from "@/domain/roadmap/roadmap"
  import { roleName } from "@/features/auth/role-name"
  import ContentText from "@/features/roadmaps/components/content-text.svelte"
  import { Trans, useTranslation } from "@/i18n"

  const FAILURE_KEYS = {
    failedAssign: "members.manage.assignments.failedAssign",
    failedUnassign: "members.manage.assignments.failedUnassign",
    unconfirmed: "members.manage.assignments.unconfirmed",
    notEligible: "members.manage.assignments.notEligible",
    notFound: "members.manage.assignments.notFound",
    forbidden: "members.manage.assignments.forbidden",
  } as const satisfies Record<string, ParseKeys>

  /** A save stopped by an assignment write (D7): what failed, and what saved before it. */
  const { problem, name }: AssignmentsAlertProps = $props()

  const translation = useTranslation()

  const failed = $derived(problem.failed)
  const saved = $derived(problem.saved)
  const role = $derived(problem.role)
  const savedAny = $derived(
    role !== null || saved.assign.length + saved.unassign.length > 0,
  )
  const failureKey = $derived<ParseKeys>(
    failed.why === "failed"
      ? failed.write === "assign"
        ? FAILURE_KEYS.failedAssign
        : FAILURE_KEYS.failedUnassign
      : FAILURE_KEYS[failed.why],
  )
</script>

{#snippet titleList(list: readonly Roadmap[])}
  {#each list as item, index (item.id)}
    {#if index > 0}{translation.t("common.nameList.separator")}{/if}<ContentText
      value={item.title}
    />
  {/each}
{/snippet}

<Alert variant="destructive">
  <AlertContent>
    {#if savedAny}
      <AlertTitle>
        {translation.t("members.manage.assignments.title")}
      </AlertTitle>
    {/if}
    <AlertDescription class="flex flex-col gap-1 wrap-anywhere">
      <p>
        <Trans i18nKey={failureKey} values={{ name }}>
          {#snippet roadmap()}
            <ContentText value={failed.roadmap.title} />
          {/snippet}
        </Trans>
      </p>
      {#if role}
        <p>
          {translation.t("members.notice.roleChanged", {
            name,
            role: roleName(role, translation.t),
          })}
        </p>
      {/if}
      {#if saved.assign.length > 0}
        <p>
          <Trans i18nKey="members.manage.assignments.assigned">
            {#snippet roadmaps()}
              {@render titleList(saved.assign)}
            {/snippet}
          </Trans>
        </p>
      {/if}
      {#if saved.unassign.length > 0}
        <p>
          <Trans i18nKey="members.manage.assignments.unassigned">
            {#snippet roadmaps()}
              {@render titleList(saved.unassign)}
            {/snippet}
          </Trans>
        </p>
      {/if}
    </AlertDescription>
  </AlertContent>
</Alert>
