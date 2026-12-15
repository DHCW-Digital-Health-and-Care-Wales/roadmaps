<script lang="ts">
  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"

  import type { ItemsView } from "../hooks/use-items-view.svelte.ts"
  import { viewIcon } from "./items-view-icon"
  import { holderClasses } from "./segmented-switch"
  import SegmentedSwitch from "./segmented-switch.svelte"

  interface ItemsViewSwitchProps {
    view: ItemsView
    onChoose: (view: ItemsView) => void
    /**
     * One button, "Compact view", pressed while the view is compact, as narrower than a
     * tablet (S2); otherwise the two-part switch (S1).
     */
    single: boolean
    /**
     * The two-part switch's height: 32px beside a section's heading, as "Undo order";
     * the one button keeps a phone's 40px.
     */
    size?: "default" | "sm" | undefined
  }

  /**
   * The switch between a roadmap's two views of its items (STY-067 D5, D13): from a
   * tablet's width a group named "View" of two buttons, Cards and Compact, joined, the
   * view in use pressed (`SegmentedSwitch`); narrower, one button with the rows icon,
   * named "Compact view", pressed while the view is compact. Either keeps focus as it is
   * pressed (S3).
   */
  const {
    view,
    onChoose,
    single,
    size = "default",
  }: ItemsViewSwitchProps = $props()

  const translation = useTranslation()
  const CardsIcon = viewIcon("cards")
  const CompactIcon = viewIcon("compact")
  const compact = $derived(view === "compact")
</script>

{#snippet cardsIcon()}
  <CardsIcon data-icon="inline-start" aria-hidden="true" />
{/snippet}

{#snippet compactIcon()}
  <CompactIcon data-icon="inline-start" aria-hidden="true" />
{/snippet}

{#if single}
  <span class={holderClasses}>
    <Button
      variant="secondary"
      size="icon"
      aria-pressed={compact}
      class="bg-transparent"
      onclick={() => {
        onChoose(compact ? "cards" : "compact")
      }}
    >
      <CompactIcon aria-hidden="true" />
      <span class="sr-only">
        {translation.t("roadmaps.view.compactView")}
      </span>
    </Button>
  </span>
{:else}
  <SegmentedSwitch
    label={translation.t("roadmaps.view.label")}
    choices={[
      {
        value: "cards",
        label: translation.t("roadmaps.view.cards"),
        icon: cardsIcon,
      },
      {
        value: "compact",
        label: translation.t("roadmaps.view.compact"),
        icon: compactIcon,
      },
    ]}
    value={view}
    {onChoose}
    {size}
    class="shrink-0"
  />
{/if}
