<script lang="ts" module>
  import type { QueryClient } from "@tanstack/svelte-query"
  import type { i18n } from "i18next"

  import type { AuthClient } from "@/domain/auth/auth-client"
  import type { AssignmentsRepositoryFor } from "@/features/assignments/assignments-repository-context.svelte.ts"
  import type { HeldState } from "@/features/roadmaps/editing/held-state"
  import type { RoadmapRepositoryFor } from "@/features/roadmaps/roadmap-repository-context.svelte.ts"
  import type { Language } from "@/i18n"

  import type { MembersRepositoryFor } from "../members-repository-context.svelte.ts"

  export interface MembersHookHostProps {
    queryClient: QueryClient
    authClient: AuthClient
    heldState: HeldState
    roadmapRepositoryFor?: RoadmapRepositoryFor | undefined
    assignmentsRepositoryFor?: AssignmentsRepositoryFor | undefined
    membersRepositoryFor?: MembersRepositoryFor | undefined
    scope?: string | null | undefined
    language?: Language | undefined
    i18n?: i18n | undefined
    run: () => void
  }
</script>

<script lang="ts">
  import { untrack } from "svelte"

  import { provideAssignmentsRepository } from "@/features/assignments/assignments-repository-context.svelte.ts"
  import { provideAuth } from "@/features/auth/auth-context.svelte.ts"
  import { provideReconnectDialog } from "@/features/auth/reconnect-dialog-context.svelte.ts"
  import AuthRunner from "@/features/auth/testing/auth-runner.svelte"
  import { setHeldState } from "@/features/roadmaps/editing/held-state-context.svelte.ts"
  import { providePendingChanges } from "@/features/roadmaps/editing/pending-changes-context.svelte.ts"
  import { provideRoadmapRepository } from "@/features/roadmaps/roadmap-repository-context.svelte.ts"
  import { setRoadmapScope } from "@/features/roadmaps/roadmap-scope.svelte.ts"
  import { setWriteHoldStore } from "@/features/roadmaps/write-hold/write-hold-context.svelte.ts"
  import { createI18n, setI18nContext } from "@/i18n"
  import { provideQueryClient } from "@/test/provide-query-client"

  import { provideMembersRepository } from "../members-repository-context.svelte.ts"

  const {
    queryClient,
    authClient,
    heldState,
    roadmapRepositoryFor = () => null,
    assignmentsRepositoryFor = () => null,
    membersRepositoryFor = () => null,
    scope = null,
    language,
    i18n: providedI18n,
    run,
  }: MembersHookHostProps = $props()

  const i18nInstance = untrack(() => providedI18n ?? createI18n({ language }))
  setI18nContext(i18nInstance)
  setHeldState(untrack(() => heldState))
  setWriteHoldStore(untrack(() => heldState.writeHold))
  provideQueryClient(untrack(() => queryClient))
  provideAuth(untrack(() => authClient))
  provideReconnectDialog()
  provideRoadmapRepository(untrack(() => roadmapRepositoryFor))
  provideAssignmentsRepository(untrack(() => assignmentsRepositoryFor))
  provideMembersRepository(untrack(() => membersRepositoryFor))
  providePendingChanges(untrack(() => heldState.pendingChanges))
  setRoadmapScope(() => scope)
</script>

<AuthRunner {run} />
