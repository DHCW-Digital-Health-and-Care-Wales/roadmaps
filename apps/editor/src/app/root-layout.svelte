<script lang="ts">
  import type { Snippet } from "svelte"

  import { beforeNavigate, refreshAll } from "$app/navigation"
  import { page } from "$app/state"
  import HeaderOnlyShell from "@/components/layout/header-only-shell.svelte"
  import LanguageSwitcher from "@/components/layout/language-switcher.svelte"
  import { useFocusOnFrameChange } from "@/components/layout/main-focus.svelte.ts"
  import NotFoundPage from "@/components/layout/not-found-page.svelte"
  import { sessionCheckFailed } from "@/domain/auth/auth-client"
  import AccountMenu from "@/features/auth/components/account-menu.svelte"
  import AuthNotice from "@/features/auth/components/auth-notice.svelte"
  import ConnectionStatus from "@/features/auth/components/connection-status.svelte"
  import SessionCheckFailed from "@/features/auth/components/session-check-failed.svelte"
  import { INVITATION_PATH } from "@/features/auth/invitation-token"
  import LoadingPage from "@/features/auth/pages/loading-page.svelte"
  import SigningInPage from "@/features/auth/pages/signing-in-page.svelte"
  import {
    setAuthNoticeContext,
    useAuthNotice,
  } from "@/features/auth/use-auth-notice.svelte.ts"
  import { useAuth } from "@/features/auth/use-auth.svelte.ts"
  import { useShell } from "@/features/auth/use-shell.svelte.ts"
  import DisconnectQuestion from "@/features/roadmaps/editing/disconnect-question.svelte"
  import { useChangedRoadmapCount } from "@/features/roadmaps/editing/pending-changes-context.svelte.ts"
  import { useWorkspaceTenant } from "@/features/roadmaps/navigation/workspace-links.svelte.ts"
  import { setRoadmapScope } from "@/features/roadmaps/roadmap-scope.svelte.ts"
  import { isActiveRoutePath, parseHashRouteUrl } from "@/lib/hash-route-url"

  import { useExternalHashNavigation } from "./external-hash-navigation.svelte.ts"
  import type { AppRuntime } from "./runtime"
  import WorkspaceFrame from "./workspace-frame.svelte"

  interface Props {
    runtime: AppRuntime
    children: Snippet
  }

  /**
   * Every page's frame: the workspace's, or, in API mode, the header-only one outside any
   * tenant (STY-109 D4). The page notice and the roadmap reads' tenant are decided here,
   * above both, so a notice outlives a move from one frame to the other. Also re-runs
   * active route guards via `refreshAll()` whenever an API session change could move the
   * tab (STY-109 D10, D14), and renders the startup pending shell (`LoadingPage` or
   * `SigningInPage` on `/auth/callback`) while the initial session check answers (D16).
   */
  const { runtime, children }: Props = $props()

  const auth = useAuth()
  const notice = useAuthNotice()
  setAuthNoticeContext(notice)
  const shell = useShell()
  useFocusOnFrameChange(() => shell.current)
  const tenant = useWorkspaceTenant()
  setRoadmapScope(() => tenant.current?.tenantSlug ?? null)
  const unpublishedRoadmaps = useChangedRoadmapCount()

  const currentPathname = $derived(parseHashRouteUrl(page.url).pathname)
  const waitingForSession = $derived(
    auth.mode === "api" &&
      auth.state.status === "initializing" &&
      page.status < 400,
  )
  const externalHash = useExternalHashNavigation({
    isApiMode: auth.mode === "api",
    getInvitationToken: () => runtime.invitationToken,
  })

  $effect(() =>
    runtime.subscribeRouteRefresh(() => {
      void refreshAll()
    }),
  )

  // Fail closed: clear any held invitation token whenever an in-app navigation targets
  // any route other than `/invitations/accept` (even before `InvitationAcceptPage` mounts
  // or when navigating to an unmatched 404 route where SPA mode sets `willUnload: true`).
  beforeNavigate((navigation) => {
    if (navigation.type === "leave") return
    const toPath = navigation.to?.url
      ? parseHashRouteUrl(navigation.to.url).pathname
      : null
    if (!isActiveRoutePath((toPath ?? "").toLowerCase(), INVITATION_PATH)) {
      runtime.invitationToken.clear()
    }
  })
</script>

{#snippet headerActions()}
  <ConnectionStatus />
  <LanguageSwitcher />
  <AccountMenu />
{/snippet}

{#snippet pageContent()}
  {#if externalHash.unmatchedHash}
    <NotFoundPage />
  {:else if waitingForSession}
    {#if currentPathname === "/auth/callback"}
      <SigningInPage />
    {:else}
      <LoadingPage />
    {/if}
  {:else}
    {@render children()}
  {/if}
{/snippet}

{#if shell.current === "gate"}
  <!--
    Outside any tenant: sign-in and what follows it, or a startup session check that
    couldn't answer, whose card stands for the page and says why itself (D16).
  -->
  <HeaderOnlyShell {headerActions}>
    {#if sessionCheckFailed(auth.state)}
      <SessionCheckFailed />
    {:else}
      <AuthNotice class="mx-auto w-full max-w-130" />
      {@render pageContent()}
    {/if}
  </HeaderOnlyShell>
{:else}
  <WorkspaceFrame
    {headerActions}
    unpublishedRoadmaps={unpublishedRoadmaps.current}
  >
    {@render pageContent()}
  </WorkspaceFrame>
{/if}

<!-- Inside the router, so the roadmaps it names are links. -->
<DisconnectQuestion />
