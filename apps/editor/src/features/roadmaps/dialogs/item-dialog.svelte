<script lang="ts">
  import { useTranslation } from "@/i18n"

  import AddItemForms from "./add-item-forms.svelte"
  import type { ItemDialogProps } from "./dialog-types"
  import FormDialog from "./form-dialog.svelte"
  import ItemForm from "./item-form.svelte"

  /**
   * The item dialog (EPC-011): the one place an item is added and edited. Given an
   * `item` it edits it (STY-044); given none it adds one, or several (STY-046). It closes
   * as `FormDialog` sets.
   */
  const props: ItemDialogProps = $props()

  const translation = useTranslation()
  const editing = $derived("item" in props)
</script>

<FormDialog
  open={props.open}
  title={translation.t(
    editing ? "roadmaps.edit.itemHeading" : "roadmaps.edit.addItem.title",
  )}
  onClose={props.onClose}
  opener={props.opener}
>
  {#snippet children(labelledBy)}
    {#if "item" in props}
      <ItemForm
        {labelledBy}
        tagsInUse={props.tagsInUse}
        organisations={props.organisations}
        opened={props.opened}
        item={props.item}
        onDone={props.onDone}
      />
    {:else}
      <AddItemForms
        {labelledBy}
        tagsInUse={props.tagsInUse}
        organisations={props.organisations}
        action={props.action}
        start={props.start}
        onAdd={props.onAdd}
      />
    {/if}
  {/snippet}
</FormDialog>
