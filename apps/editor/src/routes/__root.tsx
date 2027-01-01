import { createRootRouteWithContext, Outlet } from "@tanstack/react-router"

import { AppShell } from "@/components/layout/app-shell"
import { sessionCheckFailed } from "@/domain/auth/auth-client"
import { HeaderOnlyShell } from "@/components/layout/header-only-shell"
import { LanguageSwitcher } from "@/components/layout/language-switcher"
import { useFocusOnFrameChange } from "@/components/layout/main-focus"
import { NotFoundPage } from "@/components/layout/not-found-page"
import { AccountMenu } from "@/features/auth/components/account-menu"
import { AuthNotice } from "@/features/auth/components/auth-notice"
import { ConnectionStatus } from "@/features/auth/components/connection-status"
import { SessionCheckFailed } from "@/features/auth/components/session-check-failed"
import type { AppRouteContext } from "@/features/auth/route-context"
import { useAuth } from "@/features/auth/use-auth"
import {
  AuthNoticeContext,
  useAuthNotice,
} from "@/features/auth/use-auth-notice"
import { useShell } from "@/features/auth/use-shell"
import { DisconnectQuestion } from "@/features/roadmaps/editing/disconnect-question"
import { RoadmapListViewProvider } from "@/features/roadmaps/list-view/roadmap-list-view-provider"
import { NavigationFilterBox } from "@/features/roadmaps/navigation/navigation-filter"
import { useNavigationFilter } from "@/features/roadmaps/navigation/navigation-filter-context"
import { NavigationFilterProvider } from "@/features/roadmaps/navigation/navigation-filter-provider"
import { OrganisationBand } from "@/features/roadmaps/navigation/organisation-band"
import { RoadmapNavigation } from "@/features/roadmaps/navigation/roadmap-navigation"
import { useWorkspaceTenant } from "@/features/roadmaps/navigation/workspace-links"
import { RoadmapScopeContext } from "@/features/roadmaps/roadmap-scope"
import { HeaderSearch } from "@/features/search/components/header-search"

export const Route = createRootRouteWithContext<AppRouteContext>()({
  component: RootLayout,
  notFoundComponent: NotFoundPage,
})

/**
 * Every page's frame: the workspace's, or, in API mode, the header-only one outside any
 * tenant (STY-109 D4). The page notice and the roadmap reads' tenant are decided here,
 * above both, so a notice outlives a move from one frame to the other.
 */
function RootLayout() {
  const notice = useAuthNotice()
  const shell = useShell()
  useFocusOnFrameChange(shell)
  const tenantSlug = useWorkspaceTenant()?.tenantSlug ?? null

  return (
    <AuthNoticeContext value={notice}>
      <RoadmapScopeContext value={tenantSlug}>
        {shell === "gate" ? <GateLayout /> : <WorkspaceLayout />}
        {/* In the router, so the roadmaps it names are links. */}
        <DisconnectQuestion />
      </RoadmapScopeContext>
    </AuthNoticeContext>
  )
}

function HeaderActions() {
  return (
    <>
      <ConnectionStatus />
      <LanguageSwitcher />
      <AccountMenu />
    </>
  )
}

/**
 * A tenant's workspace, or Sheets mode's: the navigation beside the page. What the
 * navigation and the roadmap list hold between pages lives here, so leaving the frame,
 * as signing out does, lets it go.
 */
function WorkspaceLayout() {
  return (
    <NavigationFilterProvider>
      <WorkspaceShell />
    </NavigationFilterProvider>
  )
}

/** Feeds the navigation provider's reconciled change summary into `AppShell`. */
function WorkspaceShell() {
  const { summary } = useNavigationFilter()
  return (
    <RoadmapListViewProvider>
      <AppShell
        headerActions={<HeaderActions />}
        headerSearch={<HeaderSearch />}
        navigation={(form, openNavigation) => (
          <RoadmapNavigation form={form} onOpenNavigation={openNavigation} />
        )}
        navigationFilter={(form, openNavigation) => (
          <NavigationFilterBox form={form} onOpenNavigation={openNavigation} />
        )}
        navigationHead={(form) => <OrganisationBand form={form} />}
        changeSummary={summary}
      >
        <AuthNotice />
        <Outlet />
      </AppShell>
    </RoadmapListViewProvider>
  )
}

/**
 * Outside any tenant: sign-in and what follows it, or a startup session check that
 * couldn't answer, whose card stands for the page and says why itself (D16).
 */
function GateLayout() {
  const { state } = useAuth()
  return (
    <HeaderOnlyShell headerActions={<HeaderActions />}>
      {sessionCheckFailed(state) ? (
        <SessionCheckFailed />
      ) : (
        <>
          <AuthNotice className="mx-auto w-full max-w-130" />
          <Outlet />
        </>
      )}
    </HeaderOnlyShell>
  )
}
