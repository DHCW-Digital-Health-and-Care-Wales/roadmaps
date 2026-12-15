<script lang="ts" module>
  export interface CopyButtonProps {
    text: string
    buttonRef?: HTMLButtonElement | null
    label: string
    variant: "default" | "secondary"
    select: () => void
  }
</script>

<script lang="ts">
  import { Copy } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { useTranslation } from "@/i18n"

  let {
    text,
    buttonRef = $bindable(null),
    label,
    variant,
    select,
  }: CopyButtonProps = $props()

  const translation = useTranslation()
  let feedback = $state<"copied" | "manual" | null>(null)

  $effect(() => {
    if (feedback !== "copied") return
    const timer = setTimeout(() => {
      feedback = null
    }, 2500)
    return () => {
      clearTimeout(timer)
    }
  })

  const copy = useSessionAction(() => {
    async function write() {
      try {
        await navigator.clipboard.writeText(text)
        feedback = "copied"
      } catch {
        select()
        feedback = "manual"
      }
    }
    void write()
  })
</script>

<div class="flex flex-wrap items-center gap-2">
  <Button
    bind:ref={buttonRef}
    {variant}
    onclick={(
      event: MouseEvent & { currentTarget: EventTarget & HTMLButtonElement },
    ) => {
      copy(event.currentTarget)
    }}
  >
    <Copy data-icon="inline-start" aria-hidden="true" />
    {label}
  </Button>
  <span role="status" class="text-body-xs">
    {#if feedback}
      {translation.t(`members.invite.${feedback}`)}
    {/if}
  </span>
</div>
