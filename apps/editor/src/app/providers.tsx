import { CSPProvider } from "@base-ui/react/csp-provider"
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query"
import type { i18n } from "i18next"
import type { ReactNode } from "react"
import { I18nextProvider } from "react-i18next"

import { AppInfoProvider, type AppInfo } from "@/components/layout/app-info"
import { ThemeProvider } from "@/components/theme/theme-provider"
import type { AuthClient } from "@/domain/auth/auth-client"
import type { OrganisationItemsRepositoryFor } from "@/domain/roadmap/organisation-items-repository"
import type { RoadmapScratchRepositoryFor } from "@/domain/roadmap/roadmap-scratch-repository"
import type { RoadmapSnapshotsRepositoryFor } from "@/domain/roadmap/roadmap-snapshots-repository"
import type { TenantListsAdminRepositoryFor } from "@/domain/roadmap/tenant-lists-admin-repository"
import { AuthProvider } from "@/features/auth/auth-provider"
import { ReconnectDialogProvider } from "@/features/auth/components/reconnect-dialog"
import { SessionWarning } from "@/features/auth/components/session-warning"
import {
  AssignmentsRepositoryProvider,
  type AssignmentsRepositoryFor,
} from "@/features/assignments/assignments-repository-context"
import {
  MembersRepositoryProvider,
  type MembersRepositoryFor,
} from "@/features/members/members-repository-context"
import type { HeldState } from "@/features/roadmaps/editing/held-state"
import { HeldStateContext } from "@/features/roadmaps/editing/held-state-context"
import { PendingChangesProvider } from "@/features/roadmaps/editing/pending-changes-provider"
import { ListsAdminRepositoryProvider } from "@/features/roadmaps/lists-admin-repository-context"
import {
  RoadmapRepositoryProvider,
  type RoadmapRepositoryFor,
} from "@/features/roadmaps/roadmap-repository-context"
import { SnapshotsRepositoryProvider } from "@/features/roadmaps/snapshots-repository-context"
import { WriteHoldProvider } from "@/features/roadmaps/write-hold/write-hold-provider"
import type { KeptSearch } from "@/features/search/kept-search"
import { OrganisationItemsRepositoryProvider } from "@/features/search/organisation-items-repository-context"

/** What the providers need: built by `composeApp()`, or by tests with fakes. */
export interface AppServices {
  readonly i18n: i18n
  readonly queryClient: QueryClient
  readonly authClient: AuthClient
  /** The roadmap repository for the tab's scope: Sheets mode's, or a tenant's. */
  readonly roadmapRepositoryFor: RoadmapRepositoryFor
  /** A tenant's private scratch repository; none in Sheets mode or outside a tenant (STY-225 S2). */
  readonly scratchRepositoryFor: RoadmapScratchRepositoryFor
  /** A tenant's snapshots repository; none in Sheets mode or outside a tenant (STY-229 D1). */
  readonly snapshotsRepositoryFor: RoadmapSnapshotsRepositoryFor
  /** What changing a tenant's shared lists needs; none in Sheets mode or outside a tenant (STY-274). */
  readonly listsAdminRepositoryFor: TenantListsAdminRepositoryFor
  /** A tenant's members repository; none in Sheets mode or outside a tenant (STY-113 D10). */
  readonly membersRepositoryFor: MembersRepositoryFor
  /** A tenant's roadmap assignments repository; none in Sheets mode or outside a tenant (STY-168 D5). */
  readonly assignmentsRepositoryFor: AssignmentsRepositoryFor
  /** A tenant's repository of all its items; none in Sheets mode or outside a tenant (STY-320). */
  readonly organisationItemsRepositoryFor: OrganisationItemsRepositoryFor
  /** The pending edits, the write hold and what else the tab holds for its session. */
  readonly heldState: HeldState
  /** The search the tab keeps while someone signs in; always empty in Sheets mode (STY-321). */
  readonly keptSearch: KeptSearch
  readonly appInfo: AppInfo
}

export interface AppProvidersProps {
  services: AppServices
  children: ReactNode
}

/**
 * Every app-wide provider, outermost first: Base UI's CSP settings, which render no
 * inline `<style>` element, so the editor's CSP holds `style-src 'self'` (STY-118 D6;
 * the editor uses no Base UI component that renders one — copy the current rules from
 * `@base-ui/react/utils/styles.js` into `globals.css` if adding `ScrollArea`, `Select`
 * or `PasswordField`), then i18n (so everything below, the session warning included, is
 * translated), theme, query cache, auth, the dialog that asks to reconnect before an
 * action that needs a session, the roadmap data source, the members' and the
 * assignments', every item for a search, the Product Lead's pending edits (which outlive a
 * session, and decide what Disconnect asks), the hold after a write the app couldn't read
 * back, then the app's own details (version, feedback address). The reconnect dialog, the
 * hold and the session warning are dialogs over whichever page is open.
 */
export function AppProviders({ services, children }: AppProvidersProps) {
  return (
    <CSPProvider disableStyleElements>
      <I18nextProvider i18n={services.i18n}>
        <ThemeProvider>
          <QueryClientProvider client={services.queryClient}>
            <AuthProvider client={services.authClient}>
              <ReconnectDialogProvider>
                <RoadmapRepositoryProvider
                  repositoryFor={services.roadmapRepositoryFor}
                >
                  <SnapshotsRepositoryProvider
                    repositoryFor={services.snapshotsRepositoryFor}
                  >
                    <ListsAdminRepositoryProvider
                      repositoryFor={services.listsAdminRepositoryFor}
                    >
                      <MembersRepositoryProvider
                        repositoryFor={services.membersRepositoryFor}
                      >
                        <AssignmentsRepositoryProvider
                          repositoryFor={services.assignmentsRepositoryFor}
                        >
                          <OrganisationItemsRepositoryProvider
                            repositoryFor={
                              services.organisationItemsRepositoryFor
                            }
                          >
                            <HeldStateContext value={services.heldState}>
                              <PendingChangesProvider>
                                <WriteHoldProvider
                                  store={services.heldState.writeHold}
                                >
                                  <AppInfoProvider info={services.appInfo}>
                                    {children}
                                  </AppInfoProvider>
                                  <SessionWarning />
                                </WriteHoldProvider>
                              </PendingChangesProvider>
                            </HeldStateContext>
                          </OrganisationItemsRepositoryProvider>
                        </AssignmentsRepositoryProvider>
                      </MembersRepositoryProvider>
                    </ListsAdminRepositoryProvider>
                  </SnapshotsRepositoryProvider>
                </RoadmapRepositoryProvider>
              </ReconnectDialogProvider>
            </AuthProvider>
          </QueryClientProvider>
        </ThemeProvider>
      </I18nextProvider>
    </CSPProvider>
  )
}
