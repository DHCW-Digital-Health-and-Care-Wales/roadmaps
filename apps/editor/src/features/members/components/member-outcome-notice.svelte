<script lang="ts" module>
  import type { LocalisedText } from "@/domain/roadmap/localised-text"

  import type { MemberNotice } from "../use-member-write.svelte.ts"

  export interface MemberOutcomeNoticeProps {
    ref?: HTMLDivElement | null
    notice: MemberNotice
    organisation: LocalisedText
    onDismiss: () => void
  }
</script>

<script lang="ts">
  import { CircleCheck, TriangleAlert } from "@lucide/svelte"

  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import { roleName } from "@/features/auth/role-name"
  import { useNoticeDwell } from "@/features/auth/use-notice-dwell.svelte.ts"
  import ContentText from "@/features/roadmaps/components/content-text.svelte"
  import { Trans, useTranslation } from "@/i18n"

  const DONE = new Set<MemberNotice["kind"]>([
    "revoked",
    "dismissed",
    "roleChanged",
    "assignmentsSaved",
    "removed",
  ])

  /**
   * A member or invitation change's outcome as a page notice (STY-113 S3): a confirmation
   * announced as a status that clears itself after a dwell, or a warning that stays until
   * dismissed. Focus comes here when a panel or question closes on it.
   */
  let {
    ref = $bindable(null),
    notice,
    organisation: organisationName,
    onDismiss,
  }: MemberOutcomeNoticeProps = $props()

  const translation = useTranslation()
  const done = $derived(DONE.has(notice.kind))
  const dwell = useNoticeDwell(
    () => done,
    () => {
      onDismiss()
    },
  )

  const text = $derived.by((): string | null => {
    switch (notice.kind) {
      case "roleChanged":
        return translation.t(
          notice.self
            ? "members.notice.roleChangedSelf"
            : "members.notice.roleChanged",
          { name: notice.name, role: roleName(notice.role, translation.t) },
        )
      case "assignmentsSaved":
        return notice.role
          ? translation.t(
              notice.self
                ? "members.notice.assignmentsSavedRoleSelf"
                : "members.notice.assignmentsSavedRole",
              { name: notice.name, role: roleName(notice.role, translation.t) },
            )
          : translation.t(
              notice.self
                ? "members.notice.assignmentsSavedSelf"
                : "members.notice.assignmentsSaved",
              { name: notice.name },
            )
      case "unconfirmed":
      case "roleUnconfirmed":
      case "dismissFailed":
        return translation.t(`members.notice.${notice.kind}`)
      case "interrupted":
        return translation.t("members.manage.interrupted")
      case "revoked":
      case "dismissed":
      case "notPending":
      case "invitationGone":
        return translation.t(`members.notice.${notice.kind}`, {
          email: notice.email,
        })
      case "refresh":
      case "removed":
      case "memberGone":
        return null
    }
  })
</script>

<DismissibleNotice
  bind:ref
  tabindex={-1}
  role={done ? "status" : "alert"}
  variant={done ? "success" : "warning"}
  Icon={done ? CircleCheck : TriangleAlert}
  {onDismiss}
  class="max-w-2xl outline-none focus-visible:focus-ring"
  {...dwell}
>
  <p class="wrap-anywhere">
    {#if notice.kind === "refresh"}
      <Trans i18nKey="members.notice.refresh">
        {#snippet organisation()}
          <ContentText value={organisationName} />
        {/snippet}
      </Trans>
    {:else if notice.kind === "removed" || notice.kind === "memberGone"}
      <Trans
        i18nKey={notice.kind === "removed"
          ? "members.notice.removed"
          : "members.notice.memberGone"}
        values={{ name: notice.name }}
      >
        {#snippet organisation()}
          <ContentText value={organisationName} />
        {/snippet}
      </Trans>
    {:else}
      {text}
    {/if}
  </p>
</DismissibleNotice>
