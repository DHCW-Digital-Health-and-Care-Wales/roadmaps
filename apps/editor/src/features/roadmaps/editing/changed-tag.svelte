<script lang="ts">
  import { PencilLine } from "@lucide/svelte"

  import { Badge } from "@/components/ui/badge"
  import { useTranslation } from "@/i18n"

  interface ChangedTagProps {
    id?: string | undefined
    /** What it says, if not "Changed": the list card's "Unpublished changes". */
    label?: string | undefined
  }

  /** The "Changed" tag on whatever holds a pending change. */
  const { id, label }: ChangedTagProps = $props()

  const translation = useTranslation()
</script>

<Badge {id} variant="info">
  <PencilLine data-icon="inline-start" aria-hidden="true" />
  {label ?? translation.t("roadmaps.edit.changed")}
</Badge>
