import { LoaderCircleIcon } from "lucide-react"
import type { ComponentProps, Ref } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"

import { useAuth } from "../use-auth"
import { SignInAgainLink } from "./sign-in-again-link"

export interface ReconnectButtonProps {
  /** Sheets mode's button; API mode's link takes none (no caller there needs one). */
  ref?: Ref<HTMLButtonElement> | undefined
  /** Applies only to the Sheets button. The API sign-in link has one size. */
  size?: ComponentProps<typeof Button>["size"]
  /** Called after reconnecting has started, inside the same click. */
  onReconnect?: (() => void) | undefined
}

/**
 * Reconnect, offered where an expired session blocks content or an action. It stays
 * labelled "Reconnect" (busy, still focusable) while the popup is open.
 */
export function ReconnectButton({
  ref,
  size,
  onReconnect,
}: ReconnectButtonProps) {
  const { mode } = useAuth()
  // API mode signs in again in a new tab, keeping this one as it is (STY-109 D12).
  if (mode === "api") {
    return <SignInAgainLink onClick={onReconnect} />
  }
  return (
    <SheetsReconnectButton ref={ref} size={size} onReconnect={onReconnect} />
  )
}

function SheetsReconnectButton({
  ref,
  size,
  onReconnect,
}: ReconnectButtonProps) {
  const { t } = useTranslation()
  const { state, connect } = useAuth()
  const busy = state.status === "connecting"

  return (
    <Button
      ref={ref}
      size={size}
      disabled={busy}
      focusableWhenDisabled
      aria-busy={busy}
      onClick={() => {
        // Synchronous inside the click, or the browser blocks the sign-in popup (ADR-003).
        connect()
        onReconnect?.()
      }}
    >
      {busy && (
        <LoaderCircleIcon
          data-icon="inline-start"
          aria-hidden="true"
          className="animate-spin"
        />
      )}
      {t("auth.reconnect")}
    </Button>
  )
}
