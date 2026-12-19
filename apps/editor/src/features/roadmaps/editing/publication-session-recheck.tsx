import { InfoIcon, KeyRoundIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  Alert,
  AlertAction,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { SignInAgainLink } from "@/features/auth/components/sign-in-again-link"
import { useApiAuth } from "@/features/auth/use-api-auth"

import type { PublicationRecheckStatus } from "./use-publication-recheck"

export interface PublicationSessionRecheckProps {
  expired: boolean
  recheck: PublicationRecheckStatus
  onRetryRecheck: () => void
}

function ExpiredSessionAlert() {
  const { t } = useTranslation()
  const { refreshSession, getSnapshot } = useApiAuth()
  const [opened, setOpened] = useState(false)
  const [checking, setChecking] = useState(false)
  const [checked, setChecked] = useState<"not-yet" | "failed" | null>(null)

  const checkSignedIn = () => {
    setChecked(null)
    setChecking(true)
    void refreshSession().then(() => {
      setChecking(false)
      const after = getSnapshot()
      if (after.status === "expired") {
        setChecked(
          after.lastError === "session-check-failed" ? "failed" : "not-yet",
        )
      }
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <Alert variant="warning">
        <KeyRoundIcon aria-hidden="true" />
        <AlertContent>
          <AlertTitle>{t("roadmaps.publication.expired.title")}</AlertTitle>
          <AlertDescription>
            <p>{t("roadmaps.publication.expired.description")}</p>
            {opened && (
              <p className="mt-2 text-body-xs text-muted-foreground">
                {t("auth.reconnectDialog.api.waiting")}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <SignInAgainLink
                size="sm"
                onClick={() => {
                  setOpened(true)
                }}
              />
              {opened && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={checking}
                  focusableWhenDisabled
                  aria-busy={checking}
                  onClick={checkSignedIn}
                >
                  {t("auth.reconnectDialog.api.signedIn")}
                </Button>
              )}
            </div>
          </AlertDescription>
        </AlertContent>
      </Alert>
      {checked === "not-yet" && (
        <Alert role="status" variant="info">
          <InfoIcon aria-hidden="true" />
          <AlertContent>
            <AlertDescription>
              {t("auth.reconnectDialog.api.notYet")}
            </AlertDescription>
          </AlertContent>
        </Alert>
      )}
      {checked === "failed" && (
        <Alert variant="warning">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertContent>
            <AlertTitle>{t("auth.reconnectDialog.api.failed")}</AlertTitle>
            <AlertDescription>
              {t("auth.errors.session-check-failed")}
            </AlertDescription>
          </AlertContent>
        </Alert>
      )}
    </div>
  )
}

/**
 * Shared inline `3R3` expired-session and post-reconnect recheck alerts rendered inside
 * API-mode publication and unpublish confirmation dialogs (`STY-218` S6, D7):
 *
 * - Keeps the selected version and confirmation on screen while the member signs in again
 *   in a new tab; "I've signed in" refreshes auth state once, letting `usePublicationRecheck`
 *   drive the single post-reconnect status recheck (never auto-submitting).
 * - Renders `rechecking`, `rechecked`, or `failed` (with Retry) once authentication is
 *   connected again.
 */
export function PublicationSessionRecheck({
  expired,
  recheck,
  onRetryRecheck,
}: PublicationSessionRecheckProps) {
  const { t } = useTranslation()

  if (expired) {
    return <ExpiredSessionAlert />
  }

  if (recheck === "rechecking") {
    return (
      <Alert role="status" variant="info">
        <InfoIcon aria-hidden="true" />
        <AlertContent>
          <AlertDescription>
            {t("roadmaps.publication.expired.rechecking")}
          </AlertDescription>
        </AlertContent>
      </Alert>
    )
  }

  if (recheck === "rechecked") {
    return (
      <Alert role="status" variant="info">
        <InfoIcon aria-hidden="true" />
        <AlertContent>
          <AlertDescription>
            {t("roadmaps.publication.expired.rechecked")}
          </AlertDescription>
        </AlertContent>
      </Alert>
    )
  }

  if (recheck === "failed") {
    return (
      <Alert variant="warning">
        <TriangleAlertIcon aria-hidden="true" />
        <AlertContent>
          <AlertDescription>
            {t("roadmaps.publication.expired.recheckFailed")}
          </AlertDescription>
        </AlertContent>
        <AlertAction>
          <Button variant="secondary" size="sm" onClick={onRetryRecheck}>
            {t("common.retry")}
          </Button>
        </AlertAction>
      </Alert>
    )
  }

  return null
}
