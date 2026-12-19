import { InfoIcon, TriangleAlertIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"

import type { SignInAgainCheckResult } from "../use-sign-in-again-check"

/** Shared status/warning alerts rendered after "I've signed in" finds the session still expired. */
export function SignInAgainOutcomeAlerts({
  checked,
}: {
  checked: SignInAgainCheckResult
}) {
  const { t } = useTranslation()

  if (checked === "not-yet") {
    return (
      <Alert role="status" variant="info">
        <InfoIcon aria-hidden="true" />
        <AlertContent>
          <AlertDescription>
            {t("auth.reconnectDialog.api.notYet")}
          </AlertDescription>
        </AlertContent>
      </Alert>
    )
  }

  if (checked === "failed") {
    return (
      <Alert variant="warning">
        <TriangleAlertIcon aria-hidden="true" />
        <AlertContent>
          <AlertTitle>{t("auth.reconnectDialog.api.failed")}</AlertTitle>
          <AlertDescription>
            {t("auth.errors.session-check-failed")}
          </AlertDescription>
        </AlertContent>
      </Alert>
    )
  }

  return null
}
