<script lang="ts">
  import { useTranslation } from "@/i18n"

  import { useAddingRoadmap } from "../hooks/use-add-roadmap.svelte.ts"
  import AddRoadmapForm from "./add-roadmap-form.svelte"
  import type { RoadmapDialogProps } from "./dialog-types"
  import EditRoadmapForm from "./edit-roadmap-form.svelte"
  import FormDialog from "./form-dialog.svelte"

  /**
   * The roadmap dialog (EPC-011): the one place a roadmap is added, and where its product
   * details are edited. Given a `roadmap` it edits it, with its title, every product
   * details field and its last update, and no short name (STY-043); given none it adds
   * one (STY-041). It closes as `FormDialog` sets, except while a roadmap is being added.
   */
  const props: RoadmapDialogProps = $props()

  const translation = useTranslation()
  const adding = useAddingRoadmap()
  const editing = $derived("roadmap" in props)
</script>

<FormDialog
  open={props.open}
  title={translation.t(
    editing ? "roadmaps.edit.roadmapHeading" : "roadmaps.add.title",
  )}
  busy={!editing && adding.current}
  onClose={props.onClose}
  opener={props.opener}
>
  {#snippet children(titleId)}
    {#if "roadmap" in props}
      <EditRoadmapForm
        labelledBy={titleId}
        roadmap={props.roadmap}
        onDone={props.onDone}
      />
    {:else}
      <AddRoadmapForm
        labelledBy={titleId}
        roadmaps={props.roadmaps}
        onAdded={props.onAdded}
        onClose={props.onClose}
      />
    {/if}
  {/snippet}
</FormDialog>
