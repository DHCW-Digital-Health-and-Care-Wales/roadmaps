<script lang="ts">
  import { page } from "$app/state"
  import type { QueryClient } from "@tanstack/svelte-query"
  import type { i18n } from "i18next"
  import { untrack } from "svelte"

  import { provideAppInfo } from "@/components/layout/app-info"
  import type { AuthClient } from "@/domain/auth/auth-client"
  import { provideAuth } from "@/features/auth/auth-context.svelte.ts"
  import { createI18n, setI18nContext, type Language } from "@/i18n"
  import { provideQueryClient } from "@/test/provide-query-client"

  import type { HeldState } from "../editing/held-state"
  import { setHeldState } from "../editing/held-state-context.svelte.ts"
  import { providePendingChanges } from "../editing/pending-changes-context.svelte.ts"
  import NavigationSearchAnnouncement from "../navigation/navigation-search-announcement.svelte"
  import { provideNavigationSearch } from "../navigation/navigation-search-context.svelte.ts"
  import {
    provideRoadmapRepository,
    type RoadmapRepositoryFor,
  } from "../roadmap-repository-context.svelte.ts"
  import { setRoadmapScope } from "../roadmap-scope.svelte.ts"
  import NavigationShellBody from "./navigation-shell-body.svelte"

  interface Props {
    queryClient: QueryClient
    authClient: AuthClient
    heldState: HeldState
    roadmapRepositoryFor: RoadmapRepositoryFor
    language?: Language | undefined
    i18n?: i18n | undefined
  }

  const {
    queryClient,
    authClient,
    heldState,
    roadmapRepositoryFor,
    language,
    i18n: providedI18n,
  }: Props = $props()

  const tenantSlug = $derived(
    authClient.mode === "api"
      ? ((page.params as Record<string, string | undefined>).tenantSlug ?? null)
      : null,
  )

  setI18nContext(untrack(() => providedI18n ?? createI18n({ language })))
  setHeldState(untrack(() => heldState))
  provideQueryClient(untrack(() => queryClient))
  provideAuth(untrack(() => authClient))
  provideRoadmapRepository(untrack(() => roadmapRepositoryFor))
  providePendingChanges(untrack(() => heldState.pendingChanges))
  setRoadmapScope(() => tenantSlug)
  provideAppInfo({ version: "test" })
  const search = provideNavigationSearch()
</script>

<NavigationShellBody />
<NavigationSearchAnnouncement said={search.said} />
