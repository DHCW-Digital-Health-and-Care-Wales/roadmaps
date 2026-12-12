import { useTranslation } from "react-i18next"

import {
  Alert,
  AlertAction,
  AlertContent,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useSessionAction } from "@/features/auth/session-action"

export function InvitationLoadError({
  message,
  retry,
  busy = false,
}: {
  message: "rolesFailed" | "providersFailed" | "listFailed"
  retry: () => void
  busy?: boolean
}) {
  const { t } = useTranslation()
  const again = useSessionAction(retry)
  return (
    <Alert variant="destructive">
      <AlertContent>
        <AlertTitle>{t(`members.invite.${message}`)}</AlertTitle>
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
