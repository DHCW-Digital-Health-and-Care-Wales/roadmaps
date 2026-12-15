<script lang="ts">
  import { Upload } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"

  import type { PublishAction } from "./pending-changes-store"

  /** On a phone, the buttons' padding trimmed to give the count room (STY-060 D5). */
  const phonePaddingClasses = "max-sm:px-3"

  interface PendingBarProps {
    action: PublishAction
    /** How many changes are pending. */
    count: number
    discardButton?: HTMLButtonElement | null | undefined
    publishButton?: HTMLButtonElement | null | undefined
    /** Publish is unavailable, though focusable. */
    publishHeld: boolean
    /** A publish is under way. */
    publishing: boolean
    /** Discard is unavailable, though focusable. */
    discardHeld: boolean
    /** Called with the button to return to. Null hides the action after edit access is lost. */
    onPublish: ((from: HTMLButtonElement) => void) | null
    onDiscard: () => void
  }

  /**
   * A roadmap's pending changes at the foot of the screen (STY-052 S2): their count, then
   * Publish (or Save, STY-025 S11) and Discard, short labels whose names say what they
   * act on, "Publish changes" and "Discard all changes" (D11, D18). One row at every
   * width (STY-060 S6, D3): on a phone the count wraps where it must, and Publish drops its
   * icon and both buttons some padding, to give it room (D5). After access is lost,
   * only Discard remains (STY-181).
   */
  let {
    action,
    count,
    discardButton = $bindable(null),
    publishButton = $bindable(null),
    publishHeld,
    publishing,
    discardHeld,
    onPublish,
    onDiscard,
  }: PendingBarProps = $props()

  const translation = useTranslation()
</script>

<div class="flex items-center justify-between gap-3">
  <p class="min-w-0 font-bold" role="status">
    {translation.t(`roadmaps.publish.pending.${action}`, { count })}
  </p>
  <div class="flex shrink-0 gap-3">
    {#if onPublish}
      <Button
        bind:ref={publishButton}
        disabled={publishHeld}
        focusableWhenDisabled
        aria-busy={publishing}
        aria-label={translation.t(`roadmaps.publish.action.${action}`)}
        class={phonePaddingClasses}
        onclick={(event: MouseEvent & { currentTarget: HTMLButtonElement }) => {
          onPublish(event.currentTarget)
        }}
      >
        <Upload
          data-icon="inline-start"
          aria-hidden="true"
          class="max-sm:hidden"
        />
        {translation.t(`roadmaps.publish.bar.${action}`)}
      </Button>
    {/if}
    <Button
      bind:ref={discardButton}
      variant="secondary"
      disabled={discardHeld}
      focusableWhenDisabled
      aria-label={translation.t("roadmaps.publish.discardAll")}
      class={phonePaddingClasses}
      onclick={onDiscard}
    >
      {translation.t("roadmaps.publish.bar.discard")}
    </Button>
  </div>
</div>
