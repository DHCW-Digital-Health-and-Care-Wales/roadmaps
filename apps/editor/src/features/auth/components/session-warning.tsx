import { XIcon } from "lucide-react"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useReturnFocus } from "@/components/layout/use-return-focus"
import { Button } from "@/components/ui/button"
import { formatDuration } from "@/i18n"

import { apiSessionOf, type AuthState } from "@/domain/auth/auth-client"

import { useRequestDisconnect } from "../disconnect-request"
import { useAuth } from "../use-auth"
import { useSessionWarning } from "../use-session-warning"
import { SignInAgainLink } from "./sign-in-again-link"

/** What follows the countdown, by warning. */
const afterwards = {
  sheets: "auth.sessionWarning.afterwards",
  idle: "auth.sessionWarning.afterwardsApi",
  limit: "auth.sessionWarning.limitAfterwards",
} as const satisfies Record<WarningKind, string>

/**
 * The moment the countdown is announced: each whole minute, then at 30 seconds. Between
 * them it stays the same, so the live region is not re-read every second.
 */
function announcedAt(secondsLeft: number): number {
  if (secondsLeft <= 30) return 30
  return Math.ceil(secondsLeft / 60) * 60
}

/**
 * Which warning a session gets: Sheets' (renewed by Google's popup), API mode's idle
 * limit (extended in place), or API mode's 10-hour limit, which only a new sign-in moves
 * (STY-109 D6, Design 4A).
 */
type WarningKind = "sheets" | "idle" | "limit"

function warningKind(state: AuthState): WarningKind {
  const session = apiSessionOf(state)
  if (!session) return "sheets"
  return state.status === "connected" &&
    state.expiresAt >= session.absoluteExpiresAt
    ? "limit"
    : "idle"
}

/**
 * DHCW's timeout warning, two minutes before the session ends: a countdown, "Stay
 * connected" (a renewal, inside the click, so Google's popup is allowed) and
 * "Disconnect"; in API mode "Stay signed in" (an extension) and "Sign out", or, at the
 * 10-hour limit, "Sign in again" in a new tab, which closes the warning once this tab
 * finds the later limit (D18). Escape or Close leave the session to run out. Focus
 * returns to where it was when the warning closes.
 */
export function SessionWarning() {
  const { open, secondsLeft, close } = useSessionWarning()
  const { state, connect } = useAuth()
  const disconnect = useRequestDisconnect()
  const kind = warningKind(state)

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
    >
      {open && (
        <SessionWarningContent
          kind={kind}
          secondsLeft={secondsLeft}
          onStay={() => {
            // Synchronous inside the click, or the browser blocks the popup (ADR-003).
            connect()
            close()
          }}
          onDisconnect={() => {
            // Closed first: Disconnect may ask a question in a dialog of its own.
            close()
            disconnect()
          }}
        />
      )}
    </AlertDialog>
  )
}

interface SessionWarningContentProps {
  kind: WarningKind
  secondsLeft: number
  onStay: () => void
  onDisconnect: () => void
}

/** Mounted afresh each time the warning opens, so each opening announces anew. */
function SessionWarningContent({
  kind,
  secondsLeft,
  onStay,
  onDisconnect,
}: SessionWarningContentProps) {
  const { t } = useTranslation()
  // Stay signed in, or Sign in again at the limit: whichever is there takes focus.
  const stayRef = useRef<HTMLButtonElement & HTMLAnchorElement>(null)
  const endsIn =
    kind === "limit"
      ? "auth.sessionWarning.limitIn"
      : "auth.sessionWarning.endsIn"
  useReturnFocus()
  // Opening reads the title and description, the time included, so nothing is announced
  // until the next moment. Then the time left as that moment was reached, which a
  // throttled background tab may reach late.
  const moment = announcedAt(secondsLeft)
  const [announced, setAnnounced] = useState<{
    readonly moment: number
    readonly secondsLeft: number | null
  }>({ moment, secondsLeft: null })
  if (announced.moment !== moment) {
    setAnnounced({ moment, secondsLeft })
  }

  return (
    <AlertDialogContent initialFocus={stayRef} finalFocus={false}>
      <AlertDialogHeader className="pr-8">
        <AlertDialogTitle>{t("auth.sessionWarning.title")}</AlertDialogTitle>
        <AlertDialogDescription>
          {t(endsIn, { remaining: formatDuration(secondsLeft, t) })}{" "}
          {t(afterwards[kind])}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <p role="status" className="sr-only">
        {announced.secondsLeft !== null &&
          t(endsIn, { remaining: formatDuration(announced.secondsLeft, t) })}
      </p>
      <AlertDialogFooter>
        {kind === "limit" ? (
          <SignInAgainLink ref={stayRef} />
        ) : (
          <Button ref={stayRef} onClick={onStay}>
            {t(
              kind === "idle"
                ? "auth.sessionWarning.staySignedIn"
                : "auth.sessionWarning.stayConnected",
            )}
          </Button>
        )}
        <Button variant="secondary" onClick={onDisconnect}>
          {t(kind === "sheets" ? "auth.disconnect" : "auth.api.signOut")}
        </Button>
      </AlertDialogFooter>
      <AlertDialogCancel
        variant="ghost"
        size="icon-sm"
        className="absolute top-4 right-4"
        aria-label={t("common.close")}
      >
        <XIcon aria-hidden="true" />
      </AlertDialogCancel>
    </AlertDialogContent>
  )
}
