import { LoaderCircleIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

export interface ProviderButtonProps {
  /** What pressing it does, naming the provider ("Sign in with Google"). */
  label: string
  disabled?: boolean | undefined
  /** Shows the sign-in under way. */
  busy: boolean
  onClick: () => void
}

/**
 * A full-width button that starts a sign-in with one provider, on sign-in and on an
 * invitation (STY-112 D13). Its label wraps rather than clipping, so the longest Welsh
 * one fits a 375px screen.
 */
export function ProviderButton({
  label,
  disabled = false,
  busy,
  onClick,
}: ProviderButtonProps) {
  return (
    <Button
      wrap="balance"
      className="w-full text-center"
      disabled={disabled}
      focusableWhenDisabled
      aria-busy={busy}
      onClick={onClick}
    >
      {busy && (
        <LoaderCircleIcon
          data-icon="inline-start"
          aria-hidden="true"
          className="animate-spin"
        />
      )}
      {label}
    </Button>
  )
}
