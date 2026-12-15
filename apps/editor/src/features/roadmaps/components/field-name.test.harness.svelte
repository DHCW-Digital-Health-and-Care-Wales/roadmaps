<script lang="ts">
  import FieldName from "./field-name.svelte"

  const { field }: { field?: string | undefined } = $props()
</script>

<p>
  <FieldName {field}>Name</FieldName>
</p>
