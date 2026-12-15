<script lang="ts">
  import type { Snippet } from "svelte"

  import { beforeNavigate, goto, refreshAll } from "$app/navigation"
  import { match, resolve } from "$app/paths"
  import { page } from "$app/state"
  import type { ResolvedPathname } from "$app/types"
  import HeaderOnlyShell from "@/components/layout/header-only-shell.svelte"
  import LanguageSwitcher from "@/components/layout/language-switcher.svelte"
  import { useFocusOnFrameChange } from "@/components/layout/main-focus.svelte.ts"
  import NotFoundPage from "@/components/layout/not-found-page.svelte"
  import { sessionCheckFailed } from "@/domain/auth/auth-client"
  import AccountMenu from "@/features/auth/components/account-menu.svelte"
  import AuthNotice from "@/features/auth/components/auth-notice.svelte"
  import ConnectionStatus from "@/features/auth/components/connection-status.svelte"
  import SessionCheckFailed from "@/features/auth/components/session-check-failed.svelte"
  import {
    canonicalInvitationAddress,
    INVITATION_PATH,
    takeInvitationToken,
  } from "@/features/auth/invitation-token"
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
  import { resolveHashPath } from "@/lib/resolve-route"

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
  let unmatchedHash = $state(false)

  $effect(() =>
    runtime.subscribeRouteRefresh(() => {
      void refreshAll()
    }),
  )

  function resolveHashAddress(address: string) {
    const queryAt = address.indexOf("?")
    const pathname = queryAt === -1 ? address : address.slice(0, queryAt)
    const search = queryAt === -1 ? "" : address.slice(queryAt)
    return resolveHashPath(pathname, search)
  }

  function hasSvelteKitHistoryState(state: unknown): boolean {
    return (
      typeof state === "object" &&
      state !== null &&
      "sveltekit:metadata" in state
    )
  }

  function safeDecodeFragment(raw: string): string {
    try {
      return decodeURIComponent(raw)
    } catch {
      return raw
    }
  }

  function scrollAndFocusFragment(target: HTMLElement): void {
    if (typeof target.scrollIntoView === "function") {
      target.scrollIntoView()
    }
    if (!target.hasAttribute("tabindex") && target.tabIndex < 0) {
      target.tabIndex = -1
      target.addEventListener(
        "blur",
        () => {
          target.removeAttribute("tabindex")
        },
        { once: true },
      )
    }
    target.focus({ preventScroll: true })
  }

  // SvelteKit 3's hash router calls `location.reload()` when a `popstate` arrives without
  // its history metadata (URL-bar edits or external hash navigation). In this editor,
  // Sheets tokens and pending edits live in memory only (ADR-003), so intercept every
  // non-metadata hash `popstate` and route through the SPA router (or render `NotFoundPage`
  // in-app for unmatched paths, or scroll/focus an in-page anchor) instead of reloading the
  // tab. Only active when SvelteKit's real client router booted (i.e. not under unit-test
  // kit mocks).
  $effect(() => {
    if (!hasSvelteKitHistoryState(window.history.state)) return

    let pendingTarget: ResolvedPathname | null = null
    let navSeq = 0

    const navigateExternalHash = (target: ResolvedPathname) => {
      const seq = ++navSeq
      void match(target)
        .then((matched) => {
          if (seq !== navSeq) return
          if (!matched) {
            runtime.invitationToken.clear()
            unmatchedHash = true
            return
          }
          // The browser already pushed a `state: null` history entry for the external hash
          // edit. Rewinding onto the previous SvelteKit entry (ignored by SvelteKit because
          // its `historyIndex` equals `current_history_index`) and calling `goto(target)`
          // replaces that entry with a real SvelteKit entry carrying fresh `historyIndex` /
          // `navigationIndex` and `history_info`, so subsequent Back / Forward work.
          if (window.history.length > 1) {
            pendingTarget = target
            window.history.back()
            return
          }
          unmatchedHash = false
          void goto(target, { replace: true }).catch(() => {
            if (seq === navSeq) unmatchedHash = true
          })
        })
        .catch(() => {
          if (seq !== navSeq) return
          runtime.invitationToken.clear()
          unmatchedHash = true
        })
    }

    const handleHashPopState = (event: PopStateEvent) => {
      if (pendingTarget !== null) {
        const target = pendingTarget
        pendingTarget = null
        event.stopImmediatePropagation()
        unmatchedHash = false
        const seq = navSeq
        void goto(target).catch(() => {
          if (seq === navSeq) unmatchedHash = true
        })
        return
      }

      if (hasSvelteKitHistoryState(event.state)) {
        navSeq += 1
        unmatchedHash = false
        return
      }

      event.stopImmediatePropagation()

      const hash = window.location.hash
      if (hash === "" || hash === "#") {
        navigateExternalHash(resolve("/"))
        return
      }

      if (hash.startsWith("#/")) {
        const address = hash.slice(1)
        const taken = takeInvitationToken(address)
        if (taken) {
          const canonical = canonicalInvitationAddress(taken.rest)
          window.history.replaceState(window.history.state, "", `#${canonical}`)
          if (runtime.services.authClient.mode === "api") {
            runtime.invitationToken.hold(taken.token)
          }
          navigateExternalHash(resolveHashAddress(canonical))
          return
        }
        navigateExternalHash(resolveHashAddress(address))
        return
      }

      const fragment = safeDecodeFragment(hash.slice(1))
      const target = fragment ? document.getElementById(fragment) : null
      if (target) {
        scrollAndFocusFragment(target)
        return
      }
      navigateExternalHash(resolveHashAddress(hash.slice(1)))
    }
    window.addEventListener("popstate", handleHashPopState, { capture: true })
    return () => {
      navSeq += 1
      pendingTarget = null
      window.removeEventListener("popstate", handleHashPopState, {
        capture: true,
      })
    }
  })

  // Fail closed: clear any held invitation token whenever an in-app navigation targets
  // any route other than `/invitations/accept` (even before `InvitationAcceptPage` mounts
  // or when navigating to an unmatched 404 route where SPA mode sets `willUnload: true`).
  beforeNavigate((navigation) => {
    if (navigation.type === "leave") return
    unmatchedHash = false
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
  {#if unmatchedHash}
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
