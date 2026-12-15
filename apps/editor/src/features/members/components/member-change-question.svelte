<script lang="ts" module>
  import type { Snippet } from "svelte"

  export interface MemberChangeQuestionProps {
    title: string | Snippet
    description: string | Snippet
    /** The destructive action's label. */
    confirm?: string | undefined
    busy?: boolean | undefined
    problem?: string | undefined
    onConfirm?: (() => void) | undefined
    onClose: () => void
    finalFocus: () => HTMLElement | boolean
  }
</script>

<script lang="ts">
  import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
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
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { useTranslation } from "@/i18n"

  /**
   * A centred question (D6): Cancel takes focus, and a destructive action, when there is
   * one, is the only solid red on the page. Without one, Cancel is its Close.
   */
  const {
    title,
    description,
    confirm,
    busy = false,
    problem,
    onConfirm,
    onClose,
    finalFocus,
  }: MemberChangeQuestionProps = $props()

  const translation = useTranslation()
  let cancelButton = $state<HTMLButtonElement | null>(null)
  const act = useSessionAction(() => {
    if (!busy) onConfirm?.()
  })
</script>

<AlertDialog
  open
  onOpenChange={(next: boolean) => {
    if (!next && !busy) onClose()
  }}
>
  <AlertDialogContent initialFocus={() => cancelButton} {finalFocus}>
    <AlertDialogHeader>
      <AlertDialogTitle class="wrap-anywhere">
        {#if typeof title === "string"}
          {title}
        {:else}
          {@render title()}
        {/if}
      </AlertDialogTitle>
      <AlertDialogDescription class="flex flex-col gap-2">
        {#if typeof description === "string"}
          {description}
        {:else}
          {@render description()}
        {/if}
      </AlertDialogDescription>
    </AlertDialogHeader>
    {#if problem}
      <Alert variant="destructive">
        <AlertContent>
          <AlertDescription>{problem}</AlertDescription>
        </AlertContent>
      </Alert>
    {/if}
    <AlertDialogFooter>
      {#if confirm}
        <Button
          variant="destructive"
          disabled={busy}
          aria-busy={busy}
          onclick={(
            event: MouseEvent & {
              currentTarget: EventTarget & HTMLButtonElement
            },
          ) => {
            act(event.currentTarget)
          }}
        >
          {confirm}
        </Button>
      {/if}
      <AlertDialogCancel bind:ref={cancelButton} disabled={busy}>
        {translation.t(confirm ? "common.cancel" : "common.close")}
      </AlertDialogCancel>
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>
