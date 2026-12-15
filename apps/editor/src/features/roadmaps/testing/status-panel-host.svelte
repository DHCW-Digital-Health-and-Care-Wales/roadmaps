<script lang="ts">
  import StatusPanel from "../components/status-panel.svelte"

  interface Props {
    title: string
    titleAs?: "h1" | "h2" | undefined
    description: string
    compact?: boolean | undefined
    actionLabel?: string | undefined
    onAction?: (() => void) | undefined
    showIcon?: boolean | undefined
  }

  const {
    title,
    titleAs,
    description,
    compact,
    actionLabel,
    onAction,
    showIcon = false,
  }: Props = $props()
</script>

{#snippet iconSlot()}
  <span data-testid="panel-icon"></span>
{/snippet}

{#snippet actionSlot()}
  <button type="button" onclick={onAction}>{actionLabel}</button>
{/snippet}

<StatusPanel
  {title}
  {titleAs}
  {description}
  {compact}
  icon={showIcon ? iconSlot : undefined}
  action={actionLabel ? actionSlot : undefined}
/>
