import { InfoIcon, TriangleAlertIcon } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { useReturnFocus } from "@/components/layout/use-return-focus"
import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"

import { connectFailure } from "../connect-failure"
import {
  type ReconnectRequest,
  ReconnectRequestContext,
} from "../session-action"
import { useApiAuth } from "../use-api-auth"
import { useAuth } from "../use-auth"
import { ReconnectButton } from "./reconnect-button"
import { SignInAgainLink } from "./sign-in-again-link"

export interface ReconnectDialogProviderProps {
  children: ReactNode
}

/**
 * The one dialog that asks to reconnect before an action that needs a session
 * (`useSessionAction`, STY-057): Reconnect, then the action carries on; Cancel, and
 * nothing happens. Either way focus goes back to the control that was pressed. Nothing
 * pending is touched.
 */
export function ReconnectDialogProvider({
  children,
}: ReconnectDialogProviderProps) {
  const { mode, state } = useAuth()
  const connected = state.status === "connected"
  const [request, setRequest] = useState<ReconnectRequest | null>(null)
  // An API tab signed out, or signed out by another person's sign-in, drops what waited
  // on its session (STY-109 D10).
  if (request && mode === "api" && state.status === "ready") {
    setRequest(null)
  }
  // The request just reconnected for: it carries on once its dialog has gone, and focus
  // with it has gone back to the control, so whatever it opens takes focus from there.
  const [reconnected, setReconnected] = useState<ReconnectRequest | null>(null)
  if (request && connected) {
    setRequest(null)
    setReconnected(request)
  }
  useEffect(() => {
    reconnected?.carryOn()
  }, [reconnected])

  return (
    <ReconnectRequestContext value={setRequest}>
      {children}
      <AlertDialog
        open={request !== null}
        onOpenChange={(next) => {
          if (!next) setRequest(null)
        }}
      >
        {request &&
          (mode === "api" ? (
            <SignInAgainDialogContent from={request.from} />
          ) : (
            <ReconnectDialogContent from={request.from} />
          ))}
      </AlertDialog>
    </ReconnectRequestContext>
  )
}

interface ReconnectDialogContentProps {
  from: HTMLElement | null
}

/**
 * Says the session has expired and the changes are kept, then why a Reconnect from here
 * didn't succeed, if it didn't (S4). Mounted afresh for each request.
 */
function ReconnectDialogContent({ from }: ReconnectDialogContentProps) {
  const { t } = useTranslation()
  const { state } = useAuth()
  const reconnectRef = useRef<HTMLButtonElement>(null)
  // A failure from before the dialog opened is not this dialog's to say.
  const [tried, setTried] = useState(false)
  const failure = tried ? connectFailure(state) : null
  useReturnFocus(from)

  return (
    <AlertDialogContent initialFocus={reconnectRef} finalFocus={false}>
      <AlertDialogHeader>
        <AlertDialogTitle>{t("auth.reconnectDialog.title")}</AlertDialogTitle>
        <AlertDialogDescription>
          {t("auth.reconnectDialog.description")}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {failure && (
        <Alert variant="warning">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertContent>
            <AlertTitle>{t("auth.reconnectDialog.failed")}</AlertTitle>
            <AlertDescription>
              {t(`auth.errors.${failure.code}`)}
            </AlertDescription>
          </AlertContent>
        </Alert>
      )}
      <AlertDialogFooter>
        <ReconnectButton
          ref={reconnectRef}
          onReconnect={() => {
            setTried(true)
          }}
        />
        <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
      </AlertDialogFooter>
    </AlertDialogContent>
  )
}

/**
 * API mode's ask (STY-109 D11, D18): sign in again in a new tab, keeping this one as it
 * is. Once that link has been followed, it says to come back, and offers "I've signed
 * in", which asks the API at once rather than waiting for the tab's focus to; a check
 * that finds nobody, or can't answer, says so here. Signed in again, the action carries
 * on, as after a Reconnect.
 */
function SignInAgainDialogContent({ from }: ReconnectDialogContentProps) {
  const { t } = useTranslation()
  const { refreshSession, getSnapshot } = useApiAuth()
  const linkRef = useRef<HTMLAnchorElement>(null)
  const [opened, setOpened] = useState(false)
  const [checking, setChecking] = useState(false)
  // What the latest "I've signed in" found, when its answer left the session expired.
  const [checked, setChecked] = useState<"not-yet" | "failed" | null>(null)
  useReturnFocus(from)

  const checkSignedIn = async () => {
    setChecked(null)
    setChecking(true)
    await refreshSession()
    setChecking(false)
    const after = getSnapshot()
    if (after.status === "expired") {
      setChecked(
        after.lastError === "session-check-failed" ? "failed" : "not-yet",
      )
    }
  }

  return (
    <AlertDialogContent initialFocus={linkRef} finalFocus={false}>
      <AlertDialogHeader>
        <AlertDialogTitle>{t("auth.reconnectDialog.title")}</AlertDialogTitle>
        <AlertDialogDescription>
          {t("auth.reconnectDialog.api.description")}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {opened && (
        <p className="text-body-xs text-pretty text-muted-foreground">
          {t("auth.reconnectDialog.api.waiting")}
        </p>
      )}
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
      <AlertDialogFooter>
        <SignInAgainLink
          ref={linkRef}
          onClick={() => {
            setOpened(true)
          }}
        />
        {opened && (
          <Button
            variant="secondary"
            disabled={checking}
            focusableWhenDisabled
            aria-busy={checking}
            onClick={() => {
              void checkSignedIn()
            }}
          >
            {t("auth.reconnectDialog.api.signedIn")}
          </Button>
        )}
        <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
      </AlertDialogFooter>
    </AlertDialogContent>
  )
}
