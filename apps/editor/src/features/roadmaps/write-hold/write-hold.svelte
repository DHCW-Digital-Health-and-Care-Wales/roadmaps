<script lang="ts">
  import { AlertDialog } from "@/components/ui/alert-dialog"
  import { fromExternalStore } from "@/lib/from-external-store.svelte.ts"

  import WriteHoldContent from "./write-hold-content.svelte"
  import { useWriteHoldController } from "./write-hold-context.svelte.ts"

  /**
   * Holds the whole app after a write it couldn't read back (DEF-015): one dialog, which
   * nothing but a Refresh that reads closes, over every page, so nothing is done on what
   * was shown before the write. Pair with `setWriteHoldStore(...)` above the router.
   */
  const store = useWriteHoldController()
  const held = fromExternalStore(store)
</script>

<AlertDialog
  open={held.current !== null}
  onOpenChange={() => {
    // Escape does nothing: only a Refresh that reads ends the hold.
  }}
>
  {#if held.current}
    <WriteHoldContent held={held.current} {store} />
  {/if}
</AlertDialog>
