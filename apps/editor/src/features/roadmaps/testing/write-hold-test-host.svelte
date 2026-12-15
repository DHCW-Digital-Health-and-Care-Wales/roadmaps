<script lang="ts">
  import type { QueryClient } from "@tanstack/svelte-query"
  import type { i18n } from "i18next"
  import { untrack } from "svelte"

  import type { AuthClient } from "@/domain/auth/auth-client"
  import {
    provideAssignmentsRepository,
    type AssignmentsRepositoryFor,
  } from "@/features/assignments/assignments-repository-context.svelte.ts"
  import { provideAuth } from "@/features/auth/auth-context.svelte.ts"
  import AuthRunner from "@/features/auth/testing/auth-runner.svelte"
  import { createI18n, setI18nContext, type Language } from "@/i18n"
  import { provideQueryClient } from "@/test/provide-query-client"

  import type { HeldState } from "../editing/held-state"
  import { setHeldState } from "../editing/held-state-context.svelte.ts"
  import { providePendingChanges } from "../editing/pending-changes-context.svelte.ts"
  import {
    provideRoadmapRepository,
    type RoadmapRepositoryFor,
  } from "../roadmap-repository-context.svelte.ts"
  import { setRoadmapScope } from "../roadmap-scope.svelte.ts"
  import { setWriteHoldStore } from "../write-hold/write-hold-context.svelte.ts"
  import WriteHold from "../write-hold/write-hold.svelte"

  interface Props {
    queryClient: QueryClient
    authClient: AuthClient
    heldState: HeldState
    roadmapRepositoryFor?: RoadmapRepositoryFor | undefined
    assignmentsRepositoryFor?: AssignmentsRepositoryFor | undefined
    scope?: string | null | undefined
    language?: Language | undefined
    i18n?: i18n | undefined
    run?: (() => void) | undefined
  }

  const {
    queryClient,
    authClient,
    heldState,
    roadmapRepositoryFor = () => null,
    assignmentsRepositoryFor = () => null,
    scope = null,
    language,
    i18n: providedI18n,
    run,
  }: Props = $props()

  setI18nContext(untrack(() => providedI18n ?? createI18n({ language })))
  setHeldState(untrack(() => heldState))
  provideQueryClient(untrack(() => queryClient))
  provideAuth(untrack(() => authClient))
  provideRoadmapRepository(untrack(() => roadmapRepositoryFor))
  provideAssignmentsRepository(untrack(() => assignmentsRepositoryFor))
  providePendingChanges(untrack(() => heldState.pendingChanges))
  setWriteHoldStore(untrack(() => heldState.writeHold))
  setRoadmapScope(() => scope)
</script>

{#if run}
  <AuthRunner {run} />
{/if}
<WriteHold />
