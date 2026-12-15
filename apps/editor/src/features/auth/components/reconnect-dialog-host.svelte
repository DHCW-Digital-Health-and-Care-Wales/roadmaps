<script lang="ts">
  import { AlertDialog } from "@/components/ui/alert-dialog"

  import type { ReconnectDialogController } from "../reconnect-dialog-context.svelte.ts"
  import ReconnectDialog from "./reconnect-dialog.svelte"

  interface Props {
    reconnect: ReconnectDialogController
  }

  /**
   * The one dialog that asks to reconnect before an action that needs a session
   * (`useSessionAction`, STY-057): Reconnect, then the action carries on; Cancel, and
   * nothing happens. Either way focus goes back to the control that was pressed. Nothing
   * pending is touched. Sits above the router, so uses no router hooks or links.
   */
  const { reconnect }: Props = $props()
</script>

<AlertDialog
  open={reconnect.request !== null}
  onOpenChange={(next: boolean) => {
    if (!next) reconnect.dismiss()
  }}
>
  {#if reconnect.request}
    <ReconnectDialog from={reconnect.request.from} />
  {/if}
</AlertDialog>
