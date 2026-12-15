<script lang="ts" module>
  import type { MemberRole } from "@/domain/members/invitation"

  export interface RoleChangeWarningsProps {
    name: string
    from: MemberRole
    to: MemberRole
    self: boolean
    /** How many active assignments the member holds; `undefined` unread. */
    assignments: number | undefined
  }
</script>

<script lang="ts">
  import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
  import { roleChangeWarnings } from "@/domain/members/member-changes"
  import { useChangedRoadmapCount } from "@/features/roadmaps/editing/pending-changes-context.svelte.ts"
  import { useTranslation } from "@/i18n"

  /**
   * What changing the role does beyond it (D14), one line per consequence: how many active
   * assignments end, once they are read, and nothing for none (STY-169 D3).
   */
  const { name, from, to, self, assignments }: RoleChangeWarningsProps =
    $props()

  const translation = useTranslation()
  const changed = useChangedRoadmapCount()

  const lines = $derived.by(() => {
    const t = translation.t
    const { endsAssignments, unpublishable, revokesInvitations } =
      roleChangeWarnings(from.permissions, to.permissions)
    const items: string[] = []
    if (endsAssignments && assignments === undefined)
      items.push(
        t(
          self
            ? "members.manage.warnings.endsAssignmentsSelf"
            : "members.manage.warnings.endsAssignments",
          { name },
        ),
      )
    if (endsAssignments && assignments !== undefined && assignments > 0)
      items.push(
        t(
          self
            ? "members.manage.warnings.endsCountSelf"
            : "members.manage.warnings.endsCount",
          { name, count: assignments },
        ),
      )
    if (unpublishable && !self)
      items.push(t("members.manage.warnings.unpublishable"))
    if (unpublishable && self)
      items.push(
        changed.current > 0
          ? `${t("members.manage.warnings.unpublishableSelf")} ${t("members.manage.warnings.unpublishableTab")}`
          : t("members.manage.warnings.unpublishableSelf"),
      )
    if (revokesInvitations)
      items.push(
        t(
          self
            ? "members.manage.warnings.revokesInvitationsSelf"
            : "members.manage.warnings.revokesInvitations",
        ),
      )
    return items
  })
</script>

{#if lines.length > 0}
  <Alert variant="warning">
    <AlertContent>
      <AlertDescription>
        <ul class="flex flex-col gap-1">
          {#each lines as line (line)}
            <li>{line}</li>
          {/each}
        </ul>
      </AlertDescription>
    </AlertContent>
  </Alert>
{/if}
