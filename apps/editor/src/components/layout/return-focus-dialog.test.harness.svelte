<script lang="ts">
  import {
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogCancel,
  } from "@/components/ui/alert-dialog"

  import { useReturnFocus } from "./use-return-focus.svelte"

  interface Props {
    target?: HTMLElement | null | undefined
  }

  const { target }: Props = $props()
  const returnFocus = useReturnFocus(() => target)
</script>

<AlertDialogContent finalFocus={returnFocus.finalFocus}>
  <AlertDialogHeader>
    <AlertDialogTitle>Confirm action</AlertDialogTitle>
    <AlertDialogDescription>Focus returns on close.</AlertDialogDescription>
  </AlertDialogHeader>
  <AlertDialogFooter>
    <AlertDialogCancel>Close dialog</AlertDialogCancel>
  </AlertDialogFooter>
</AlertDialogContent>
