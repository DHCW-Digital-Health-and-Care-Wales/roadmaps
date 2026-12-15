<script lang="ts">
  import { untrack } from "svelte"

  import { MAIN_ID } from "@/components/layout/main-landmark"
  import { textLinkClasses } from "@/components/layout/text-link-classes"
  import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
  } from "@/components/ui/alert-dialog"
  import { Button } from "@/components/ui/button"
  import type { Roadmap } from "@/domain/roadmap/roadmap"
  import { useDisconnectQuestion } from "@/features/auth/disconnect-request.svelte.ts"
  import { useAuth } from "@/features/auth/use-auth.svelte.ts"
  import { useTranslation } from "@/i18n"
  import { isPlainClick } from "@/lib/plain-click"

  import ContentText from "../components/content-text.svelte"
  import { useRoadmaps } from "../hooks/use-roadmaps.svelte.ts"
  import { useWorkspaceLinks } from "../navigation/workspace-links.svelte.ts"
  import {
    useChangedRoadmapCountInTab,
    usePendingChanges,
  } from "./pending-changes-context.svelte.ts"

  /** The roadmaps with changes, and how many there are. */
  interface ChangedRoadmaps {
    /** Every tenant's, in the tab (STY-129 S3). */
    count: number
    /** Those of them the scope's roadmap list holds, none while it is unread. */
    roadmaps: readonly Roadmap[]
  }

  /**
   * Disconnect with pending edits: keep them for the next connection, discard, or stay. It
   * counts every tenant's in the tab, and names each roadmap with changes in the
   * workspace open, as a link to it (STY-055 D2, STY-129 S3); choosing one closes the
   * question, leaving the changes and the connection as they are, and moves focus to the
   * page it opens. Should a read leave nothing to keep while it is open, it disconnects, as
   * Disconnect does at once with nothing pending. In API mode, Sign out offers no Keep: the
   * next person to sign in may be someone else (STY-109 D10).
   */
  const translation = useTranslation()
  const auth = useAuth()
  const links = useWorkspaceLinks()
  const question = useDisconnectQuestion()
  const countInTab = useChangedRoadmapCountInTab()
  const pending = usePendingChanges()
  const roadmapsQuery = useRoadmaps()

  const current = $derived.by<ChangedRoadmaps>(() => {
    // Read `.data` unconditionally inside `$derived` for TanStack Svelte Query tracking.
    const listed = roadmapsQuery.data ?? []
    const changes = pending.current.changes
    return {
      count: countInTab.current,
      roadmaps: listed.filter(({ id }) => changes.has(id)),
    }
  })

  // While the question is open, follow changes as a read drops one; once it closes,
  // hold what it showed so its text does not change as it fades.
  let lastShown = $state.raw<ChangedRoadmaps>(untrack(() => current))
  $effect.pre(() => {
    if (question.open) lastShown = current
  })
  const shown = $derived(question.open ? current : lastShown)

  let chosen = false

  $effect(() => {
    if (question.open && current.count === 0) question.onKeep()
  })
</script>

<AlertDialog
  open={question.open}
  onOpenChange={(next: boolean) => {
    if (!next) question.onCancel()
  }}
  onOpenChangeComplete={(opened: boolean) => {
    if (!opened && chosen) {
      document.getElementById(MAIN_ID)?.focus({ preventScroll: true })
    }
    chosen = false
  }}
>
  <AlertDialogContent finalFocus={() => !chosen}>
    <AlertDialogHeader>
      <AlertDialogTitle>
        {translation.t(
          auth.mode === "api"
            ? "auth.api.signOutQuestion.title"
            : "roadmaps.disconnect.title",
        )}
      </AlertDialogTitle>
      <AlertDialogDescription>
        {translation.t(
          auth.mode === "api"
            ? "auth.api.signOutQuestion.description"
            : "roadmaps.disconnect.description",
          { count: shown.count },
        )}
      </AlertDialogDescription>
      {#if shown.roadmaps.length > 0}
        <ul
          aria-label={translation.t("layout.navigation.unpublished", {
            count: shown.count,
          })}
          class="list-disc ps-5 text-body"
        >
          {#each shown.roadmaps as roadmap (roadmap.id)}
            <li>
              <a
                href={links.current.roadmap(roadmap.id)}
                class={textLinkClasses}
                onclick={(event) => {
                  if (!isPlainClick(event)) return
                  chosen = true
                  question.onCancel()
                }}
              >
                <ContentText value={roadmap.title} />
              </a>
            </li>
          {/each}
        </ul>
      {/if}
    </AlertDialogHeader>
    <AlertDialogFooter>
      {#if auth.mode === "sheets"}
        <Button onclick={question.onKeep}>
          {translation.t("roadmaps.disconnect.keep")}
        </Button>
      {/if}
      <Button variant="destructive" onclick={question.onDiscard}>
        {translation.t(
          auth.mode === "api"
            ? "auth.api.signOutQuestion.confirm"
            : "roadmaps.disconnect.discard",
        )}
      </Button>
      <AlertDialogCancel>{translation.t("common.cancel")}</AlertDialogCancel>
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>
