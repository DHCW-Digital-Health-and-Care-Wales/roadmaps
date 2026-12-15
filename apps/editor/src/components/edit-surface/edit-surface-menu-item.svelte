<script lang="ts">
  import { AppWindow, PanelRight } from "@lucide/svelte"

  import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
  import { useTranslation } from "@/i18n"

  import { useEditSurface } from "./use-edit-surface"

  /**
   * A menu item that switches the forms between a side panel and a dialog; the label names
   * the way it switches to. It closes the menu, which hands focus back to its trigger.
   */
  const { t } = useTranslation()
  const editSurface = useEditSurface()
  const isPanel = $derived(editSurface.surface === "panel")
</script>

<DropdownMenuItem
  onSelect={() => {
    editSurface.setSurface(isPanel ? "dialog" : "panel")
  }}
>
  {#if isPanel}
    <AppWindow aria-hidden="true" />
  {:else}
    <PanelRight aria-hidden="true" />
  {/if}
  {t(isPanel ? "editSurface.useDialog" : "editSurface.useSidePanel")}
</DropdownMenuItem>
