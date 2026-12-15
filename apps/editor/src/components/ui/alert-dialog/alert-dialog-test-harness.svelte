<script lang="ts">
  import { Button } from "../button"
  import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
  } from "./index"

  const {
    mode,
    vetoClose = false,
    onOpenChange,
    onOpenChangeComplete,
  }: {
    mode: "empty" | "full" | "default-focus"
    vetoClose?: boolean
    onOpenChange?: (open: boolean) => void
    onOpenChangeComplete?: (open: boolean) => void
  } = $props()

  let open = $state(false)
  let openerEl = $state<HTMLButtonElement | null>(null)
  let cancelEl = $state<HTMLButtonElement | null>(null)
</script>

{#if mode === "empty"}
  <AlertDialog open>
    <AlertDialogContent>
      <AlertDialogTitle>Question?</AlertDialogTitle>
    </AlertDialogContent>
  </AlertDialog>
{:else if mode === "default-focus"}
  <Button
    bind:ref={openerEl}
    onclick={() => {
      open = true
    }}
  >
    Ask
  </Button>
  <AlertDialog
    {open}
    onOpenChange={(next: boolean) => {
      onOpenChange?.(next)
      if (!next && !vetoClose) open = false
    }}
    {onOpenChangeComplete}
  >
    <AlertDialogContent finalFocus={openerEl}>
      <AlertDialogHeader>
        <AlertDialogTitle>Discard changes?</AlertDialogTitle>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <Button disabled>Unavailable</Button>
        <div hidden>
          <Button>Hidden</Button>
        </div>
        <Button variant="destructive">Discard all changes</Button>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
{:else}
  <Button
    bind:ref={openerEl}
    onclick={() => {
      open = true
    }}
  >
    Ask
  </Button>
  <AlertDialog
    {open}
    onOpenChange={(next: boolean) => {
      onOpenChange?.(next)
      if (!next && !vetoClose) open = false
    }}
    {onOpenChangeComplete}
  >
    <AlertDialogContent initialFocus={cancelEl} finalFocus={openerEl}>
      <AlertDialogHeader>
        <AlertDialogTitle>Remove access?</AlertDialogTitle>
        <AlertDialogDescription>
          <ul>
            <li>Product A</li>
            <li>Product B</li>
          </ul>
          <p>Their access ends straight away.</p>
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <Button variant="destructive">Confirm</Button>
        <AlertDialogCancel bind:ref={cancelEl}>Cancel</AlertDialogCancel>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
{/if}
