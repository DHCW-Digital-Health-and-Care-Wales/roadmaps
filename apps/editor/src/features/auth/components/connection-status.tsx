import { useTranslation } from "react-i18next"

import { useAuth } from "../use-auth"

/**
 * A live region naming the connection state, visible to no one: a Product Lead sees the
 * connection only when it needs action (STY-056 D3), but a screen reader is still told
 * when it changes. It never names the user: in Sheets mode a token proves access, not
 * identity (ADR-003), and in API mode the account menu names them.
 */
export function ConnectionStatus() {
  const { t } = useTranslation()
  const { mode, state } = useAuth()

  return (
    <span role="status" className="sr-only">
      {/* API mode's session has no Google in it (STY-109 D12). */}
      {t(
        mode === "api"
          ? `auth.api.status.${state.status}`
          : `auth.status.${state.status}`,
      )}
    </span>
  )
}
