import { useTranslation } from "react-i18next"

import {
  Alert,
  AlertAction,
  AlertContent,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useSessionAction } from "@/features/auth/session-action"

/**
 * A list the Members page couldn't load beside what it shows, with Try again: the roles,
 * the sign-in options, the pending invitations or the assigned roadmaps.
 */
export function ListLoadError({
  title,
  retry,
  busy = false,
}: {
  title: string
  retry: () => void
  busy?: boolean
}) {
  const { t } = useTranslation()
  const again = useSessionAction(retry)
  return (
    <Alert variant="destructive">
      <AlertContent>
        <AlertTitle>{title}</AlertTitle>
      </AlertContent>
      <AlertAction>
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={(event) => {
            again(event.currentTarget)
          }}
        >
          {t("common.tryAgain")}
        </Button>
      </AlertAction>
    </Alert>
  )
}
