import { Link } from "@tanstack/react-router"
import {
  CircleUserRoundIcon,
  LoaderCircleIcon,
  UserRoundCogIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { EditSurfaceMenuItem } from "@/components/edit-surface/edit-surface-menu-item"
import { ThemeMenuItem } from "@/components/theme/theme-menu-item"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { ApiSession } from "@/domain/auth/api-session"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { useWorkspaceTenant } from "@/features/roadmaps/navigation/workspace-links"
import { useMenuChoice } from "@/lib/use-menu-choice"

import { useRequestDisconnect } from "../disconnect-request"
import { useAuth } from "../use-auth"
import { useConnectAction } from "../use-connect-action"
import { roleName } from "../role-name"
import { tenantName } from "../tenant-name"
import { SignInAgainLink } from "./sign-in-again-link"

/**
 * The header's menu of what a Product Lead seldom changes: the theme, where the forms
 * open, and the session's one action, Disconnect while connected, otherwise Connect
 * (Reconnect after expiry). The state itself is not shown: only a session that needs
 * action asks for it (STY-056 D3). It stays on screen as the session changes, so focus is
 * never lost with its item.
 */
export function AccountMenu() {
  return useAuth().mode === "api" ? <ApiAccountMenu /> : <SheetsAccountMenu />
}

function SheetsAccountMenu() {
  const { t } = useTranslation()
  const disconnect = useRequestDisconnect()
  // Disconnect may ask a question in a dialog: it waits for the menu to close, so the
  // dialog's focus is not handed back to the trigger from under it.
  const { choose, onOpenChangeComplete } = useMenuChoice<undefined>(disconnect)

  return (
    <DropdownMenu onOpenChangeComplete={onOpenChangeComplete}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="header"
            size="icon"
            // 32px below `sm`, as the header's other buttons, so the brand keeps its name.
            className="max-sm:size-8"
            aria-label={t("layout.account")}
          />
        }
      >
        <CircleUserRoundIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        <ThemeMenuItem />
        <EditSurfaceMenuItem />
        <DropdownMenuSeparator />
        <SessionMenuItem
          onDisconnect={() => {
            choose(undefined)
          }}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

interface SessionMenuItemProps {
  onDisconnect: () => void
}

/** Disconnect, Reconnect after expiry or Connect: the one action the session needs. */
function SessionMenuItem({ onDisconnect }: SessionMenuItemProps) {
  const { t } = useTranslation()
  const connected = useAuth().state.status === "connected"
  const { labelKey, busy, connect } = useConnectAction()

  if (connected) {
    return (
      <DropdownMenuItem onClick={onDisconnect}>
        {t("auth.disconnect")}
      </DropdownMenuItem>
    )
  }

  return (
    <DropdownMenuItem
      disabled={busy}
      // Synchronous inside the click, or the browser blocks the sign-in popup (ADR-003).
      onClick={connect}
    >
      {busy && <LoaderCircleIcon aria-hidden="true" className="animate-spin" />}
      {t(labelKey)}
    </DropdownMenuItem>
  )
}

/**
 * API mode's account menu (STY-109 Design 1A, D19): always in the header. Signed in, its
 * trigger names the person (in full from `lg`, the 375px trigger staying an icon, D5) and
 * it shows their organisation and role, the Account page, the theme, where the forms open
 * and Sign out, or, once the session has expired, Sign in again in a new tab beside it.
 * Signed out, it holds the theme alone.
 */
function ApiAccountMenu() {
  const { t } = useTranslation()
  const { state } = useAuth()
  const session = heldApiSessionOf(state)
  const signOut = useRequestDisconnect()
  // Sign out may ask a question in a dialog: it waits for the menu to close, as
  // Disconnect does.
  const { choose, onOpenChangeComplete } = useMenuChoice<undefined>(signOut)

  return (
    <DropdownMenu onOpenChangeComplete={onOpenChangeComplete}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="header"
            size={session ? "default" : "icon"}
            className={
              session
                ? // An icon alone below `lg`, 32px below `sm` as the header's other buttons.
                  "max-lg:size-10 max-lg:px-0 max-sm:size-8"
                : "max-sm:size-8"
            }
            aria-label={
              session
                ? t("layout.accountOf", { name: session.displayName })
                : t("layout.account")
            }
          />
        }
      >
        <CircleUserRoundIcon aria-hidden="true" />
        {session && (
          <span className="max-w-48 truncate max-lg:hidden">
            {session.displayName}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-56">
        {session && <PersonLabel session={session} />}
        {session && (
          <DropdownMenuItem render={<Link to="/account" />}>
            <UserRoundCogIcon aria-hidden="true" />
            {t("account.title")}
          </DropdownMenuItem>
        )}
        <ThemeMenuItem />
        {session && <EditSurfaceMenuItem />}
        {session && (
          <>
            <DropdownMenuSeparator />
            {state.status === "expired" && (
              <DropdownMenuItem render={<SignInAgainLink variant={null} />} />
            )}
            <DropdownMenuItem
              onClick={() => {
                choose(undefined)
              }}
            >
              {t("auth.api.signOut")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Who is signed in, and their role in the organisation in view (ADR-018 Option 16). */
function PersonLabel({ session }: { session: ApiSession }) {
  const { t } = useTranslation()
  const tenant = useWorkspaceTenant()
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel className="flex flex-col gap-0.5 text-foreground">
          <span className="text-body font-bold wrap-anywhere">
            {session.displayName}
          </span>
          {tenant && (
            <>
              <span>{roleName(tenant.role, t)}</span>
              <span className="text-muted-foreground">
                <ContentText value={tenantName(tenant)} />
              </span>
            </>
          )}
        </DropdownMenuLabel>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
    </>
  )
}
