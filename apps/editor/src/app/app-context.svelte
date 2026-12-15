<script lang="ts">
  import { type Snippet, untrack } from "svelte"

  import { provideEditSurface } from "@/components/edit-surface/edit-surface-context.svelte.ts"
  import { provideAppInfo } from "@/components/layout/app-info"
  import { provideTheme } from "@/components/theme/theme-context.svelte.ts"
  import { provideAssignmentsRepository } from "@/features/assignments/assignments-repository-context.svelte.ts"
  import { provideAuth } from "@/features/auth/auth-context.svelte.ts"
  import ReconnectDialogHost from "@/features/auth/components/reconnect-dialog-host.svelte"
  import SessionWarning from "@/features/auth/components/session-warning.svelte"
  import { provideReconnectDialog } from "@/features/auth/reconnect-dialog-context.svelte.ts"
  import { provideMembersRepository } from "@/features/members/members-repository-context.svelte.ts"
  import { setHeldState } from "@/features/roadmaps/editing/held-state-context.svelte.ts"
  import { providePendingChanges } from "@/features/roadmaps/editing/pending-changes-context.svelte.ts"
  import { provideRoadmapRepository } from "@/features/roadmaps/roadmap-repository-context.svelte.ts"
  import { setWriteHoldStore } from "@/features/roadmaps/write-hold/write-hold-context.svelte.ts"
  import WriteHold from "@/features/roadmaps/write-hold/write-hold.svelte"
  import { setI18nContext } from "@/i18n"

  import type { AppServices } from "./composition"

  interface Props {
    services: AppServices
    children: Snippet
  }

  /**
   * Registers every app-wide context inside `QueryClientProvider`, in dependency order:
   * i18n, held state, theme, edit surface, auth, reconnect dialog, repositories, pending
   * edits, write hold, then app info. The reconnect dialog, write hold and session warning
   * render above whichever page is open.
   */
  const { services, children }: Props = $props()

  const initial = untrack(() => services)
  setI18nContext(initial.i18n)
  setHeldState(initial.heldState)
  provideTheme()
  provideEditSurface()
  provideAuth(initial.authClient)
  const reconnect = provideReconnectDialog()
  provideRoadmapRepository(initial.roadmapRepositoryFor)
  provideMembersRepository(initial.membersRepositoryFor)
  provideAssignmentsRepository(initial.assignmentsRepositoryFor)
  providePendingChanges(initial.heldState.pendingChanges)
  setWriteHoldStore(initial.heldState.writeHold)
  provideAppInfo(() => services.appInfo)
</script>

{@render children()}
<ReconnectDialogHost {reconnect} />
<WriteHold />
<SessionWarning />
