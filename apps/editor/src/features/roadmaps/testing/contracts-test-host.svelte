<script lang="ts">
  import type { QueryClient } from "@tanstack/svelte-query"
  import type { i18n } from "i18next"
  import { type Component, untrack } from "svelte"

  import type { AuthClient } from "@/domain/auth/auth-client"
  import {
    provideAssignmentsRepository,
    type AssignmentsRepositoryFor,
  } from "@/features/assignments/assignments-repository-context.svelte.ts"
  import { provideAuth } from "@/features/auth/auth-context.svelte.ts"
  import {
    setReconnectDialogContext,
    type AskToReconnect,
  } from "@/features/auth/reconnect-dialog-context.svelte.ts"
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

  interface Props {
    queryClient: QueryClient
    authClient: AuthClient
    heldState: HeldState
    roadmapRepositoryFor?: RoadmapRepositoryFor | undefined
    assignmentsRepositoryFor?: AssignmentsRepositoryFor | undefined
    scope?: string | null | undefined
    onReconnect?: AskToReconnect | undefined
    language?: Language | undefined
    i18n?: i18n | undefined
    run?: (() => void) | undefined
    component?: Component<never> | undefined
    componentProps?: Record<string, unknown> | undefined
  }

  const {
    queryClient,
    authClient,
    heldState,
    roadmapRepositoryFor = () => null,
    assignmentsRepositoryFor = () => null,
    scope = null,
    onReconnect = () => undefined,
    language,
    i18n: providedI18n,
    run,
    component: Target,
    componentProps = {},
  }: Props = $props()

  const RenderedTarget = $derived(
    Target as unknown as Component<Record<string, unknown>> | undefined,
  )

  setI18nContext(untrack(() => providedI18n ?? createI18n({ language })))
  setHeldState(untrack(() => heldState))
  setWriteHoldStore(untrack(() => heldState.writeHold))
  setReconnectDialogContext(untrack(() => onReconnect))
  provideQueryClient(untrack(() => queryClient))
  provideAuth(untrack(() => authClient))
  provideRoadmapRepository(untrack(() => roadmapRepositoryFor))
  provideAssignmentsRepository(untrack(() => assignmentsRepositoryFor))
  providePendingChanges(untrack(() => heldState.pendingChanges))
  setRoadmapScope(() => scope)
</script>

{#if run}
  <AuthRunner {run} />
{/if}
{#if RenderedTarget}
  <RenderedTarget {...componentProps} />
{/if}
