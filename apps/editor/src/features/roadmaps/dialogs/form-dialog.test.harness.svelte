<script lang="ts">
  import { provideEditSurface } from "@/components/edit-surface/edit-surface-context.svelte.ts"

  import FormDialog from "./form-dialog.svelte"

  const {
    busy = false,
    onClose,
  }: {
    busy?: boolean | undefined
    onClose: () => void
  } = $props()

  provideEditSurface()
</script>

<FormDialog open title="A form" {busy} {onClose} opener={() => null}>
  <input aria-label="First field" />
</FormDialog>
