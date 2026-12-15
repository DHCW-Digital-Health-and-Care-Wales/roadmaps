<script lang="ts" module>
  export interface ListLoadErrorProps {
    title: string
    retry: () => void
    busy?: boolean | undefined
  }
</script>

<script lang="ts">
  import {
    Alert,
    AlertAction,
    AlertContent,
    AlertTitle,
  } from "@/components/ui/alert"
  import { Button } from "@/components/ui/button"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { useTranslation } from "@/i18n"

  /**
   * A list the Members page couldn't load beside what it shows, with Try again: the roles,
   * the sign-in options, the pending invitations or the assigned roadmaps.
   */
  const { title, retry, busy = false }: ListLoadErrorProps = $props()

  const translation = useTranslation()
  const again = useSessionAction(() => {
    retry()
  })
</script>

<Alert variant="destructive">
  <AlertContent>
    <AlertTitle>{title}</AlertTitle>
  </AlertContent>
  <AlertAction>
    <Button
      variant="secondary"
      size="sm"
      disabled={busy}
      onclick={(
        event: MouseEvent & { currentTarget: EventTarget & HTMLButtonElement },
      ) => {
        again(event.currentTarget)
      }}
    >
      {translation.t("common.tryAgain")}
    </Button>
  </AlertAction>
</Alert>
