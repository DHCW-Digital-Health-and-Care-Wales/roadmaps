<script lang="ts" module>
  import type { AuthNotice } from "../use-auth-notice.svelte.ts"

  export interface AuthNoticeCalloutProps {
    notice: AuthNotice
    onDismiss: () => void
    class?: string | undefined
  }
</script>

<script lang="ts">
  import {
    CircleAlert,
    CircleCheck,
    Info,
    TriangleAlert,
    type LucideIcon,
  } from "@lucide/svelte"
  import type { TFunction } from "i18next"

  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import type { AlertVariant } from "@/components/ui/alert"
  import type { AuthMode } from "@/domain/auth/auth-client"
  import ContentText from "@/features/roadmaps/components/content-text.svelte"
  import { Trans, useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import { useAuth } from "../use-auth.svelte.ts"
  import { useNoticeDwell } from "../use-notice-dwell.svelte.ts"

  interface Look {
    readonly variant: AlertVariant
    readonly Icon: LucideIcon
  }

  const destructive: Look = { variant: "destructive", Icon: CircleAlert }
  const warning: Look = { variant: "warning", Icon: TriangleAlert }

  /**
   * Each notice's callout: the one place a notice picks its look. Losing the tab's work to
   * another person or a lost organisation is red only when changes went (STY-109 D17).
   */
  const looks = {
    failed: () => destructive,
    cancelled: () => ({ variant: "info", Icon: Info }),
    "renewal-failed": () => warning,
    "sign-out-failed": () => warning,
    "sign-out-all-incomplete": () => warning,
    "person-mismatch": (notice) =>
      notice.changesDiscarded ? destructive : warning,
    "tenant-removed": (notice) =>
      notice.changesDiscarded ? destructive : warning,
    confirmed: () => ({ variant: "success", Icon: CircleCheck }),
  } satisfies {
    [Kind in AuthNotice["kind"]]: (
      notice: Extract<AuthNotice, { kind: Kind }>,
    ) => Look
  }

  /** The look of `notice`: the table's entry is typed per kind, so the lookup is widened. */
  function lookOf(notice: AuthNotice): Look {
    return (looks[notice.kind] as (notice: AuthNotice) => Look)(notice)
  }

  /**
   * Interrupts (`alert`) only with news the user didn't cause and nothing else announces: a
   * failure. A closed popup was the user's own doing, and a disconnect's confirmation is
   * announced by the connection status (visible to no one), so those are notes. Leaving an
   * organisation leaves the connection as it was, so its confirmation is a polite status.
   */
  function ariaRoleOf(notice: AuthNotice): "alert" | "status" | "note" {
    if (notice.kind === "confirmed") {
      return notice.code === "left" ? "status" : "note"
    }
    return notice.code === "popup-closed" ? "note" : "alert"
  }

  function titleOf(
    notice: AuthNotice,
    mode: AuthMode,
    t: TFunction,
  ): string | undefined {
    switch (notice.kind) {
      case "renewal-failed":
        return t(
          mode === "api" ? "auth.renewal.failedApi" : "auth.renewal.failed",
        )
      case "sign-out-failed":
        return t("auth.signOutFailed")
      case "sign-out-all-incomplete":
        return t("auth.api.signOutAllIncomplete")
      case "person-mismatch":
        return notice.changesDiscarded
          ? t("auth.api.personMismatchDiscarded.title")
          : undefined
      case "tenant-removed":
        return notice.changesDiscarded
          ? t("auth.api.tenantRemovedDiscarded.title")
          : undefined
      default:
        return undefined
    }
  }

  function plainTextOf(notice: AuthNotice, t: TFunction): string {
    switch (notice.kind) {
      case "confirmed":
        return notice.code === "left"
          ? ""
          : t(`auth.notifications.${notice.code}`)
      case "renewal-failed":
        return t(`auth.errors.${notice.code}`)
      case "sign-out-failed":
        return t(`auth.errors.${notice.code}`)
      case "sign-out-all-incomplete":
        return t(`auth.errors.${notice.code}`)
      case "person-mismatch":
        return notice.changesDiscarded
          ? t("auth.api.personMismatchDiscarded.description")
          : t(`auth.errors.${notice.code}`)
      case "tenant-removed":
        return notice.changesDiscarded
          ? t("auth.api.tenantRemovedDiscarded.description")
          : t("auth.api.tenantRemoved")
      default:
        return t(`auth.errors.${notice.code}`)
    }
  }

  const {
    notice,
    onDismiss,
    class: className,
  }: AuthNoticeCalloutProps = $props()

  const translation = useTranslation()
  const auth = useAuth()
  const dwell = useNoticeDwell(
    () => notice.kind === "confirmed",
    () => {
      onDismiss()
    },
  )

  const look = $derived(lookOf(notice))
  const title = $derived(titleOf(notice, auth.mode, translation.t))
</script>

<DismissibleNotice
  role={ariaRoleOf(notice)}
  variant={look.variant}
  Icon={look.Icon}
  {title}
  {onDismiss}
  class={cn("mb-6 max-w-2xl", className)}
  {...dwell}
>
  {#if notice.kind === "confirmed" && notice.code === "left"}
    <Trans
      i18nKey={notice.changesDiscarded
        ? "auth.api.leftDiscarded"
        : "auth.api.left"}
    >
      {#snippet organisation()}
        <ContentText value={notice.organisation} />
      {/snippet}
    </Trans>
  {:else if notice.kind === "renewal-failed"}
    <p>{plainTextOf(notice, translation.t)}</p>
    <p>
      {translation.t(
        auth.mode === "api"
          ? "auth.renewal.signInLater"
          : "auth.renewal.reconnectLater",
      )}
    </p>
  {:else}
    {plainTextOf(notice, translation.t)}
  {/if}
</DismissibleNotice>
