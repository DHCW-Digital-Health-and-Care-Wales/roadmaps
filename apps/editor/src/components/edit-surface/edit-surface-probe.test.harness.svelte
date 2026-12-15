<script lang="ts">
  import { useEditSurface } from "./use-edit-surface"

  const editSurface = useEditSurface()
</script>

<p data-testid="surface">{editSurface.surface}</p>
