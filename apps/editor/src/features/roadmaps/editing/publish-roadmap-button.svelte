<script lang="ts">
  import { Button } from "@/components/ui/button"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { useTranslation } from "@/i18n"

  import { publishedStateAction } from "./published-state-action"
  import PublishedStateIcon from "./published-state-icon.svelte"
  import type { PublishedState } from "./use-published-state.svelte.ts"

  interface PublishRoadmapButtonProps {
    state: PublishedState
  }

  /**
   * "Publish roadmap", a visible button while the roadmap is not published (STY-052 D15).
   * Unavailable, though focusable, while it can't be chosen (STY-035 S1). Pressed after
   * the session has expired, it asks to reconnect first, then asks (STY-057).
   */
  const { state: publishedState }: PublishRoadmapButtonProps = $props()

  const translation = useTranslation()
  const ask = useSessionAction(() => {
    publishedState.ask()
  })
  const verb = $derived(publishedStateAction(publishedState))
</script>

<Button
  variant="secondary"
  disabled={!publishedState.available}
  focusableWhenDisabled
  aria-busy={publishedState.pending}
  onclick={(event: MouseEvent & { currentTarget: HTMLButtonElement }) => {
    ask(event.currentTarget)
  }}
>
  <PublishedStateIcon
    action={verb}
    data-icon="inline-start"
    aria-hidden="true"
  />
  {translation.t(`roadmaps.publishRoadmap.action.${verb}`)}
</Button>
