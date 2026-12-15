<script lang="ts">
  import { Input } from "@/components/ui/input"

  import FormField from "../components/form-field.svelte"

  interface Props {
    id: string
    label: string
    hint?: string | undefined
    error?: string | undefined
    errorBelow?: boolean | undefined
  }

  const { id, label, hint, error, errorBelow }: Props = $props()
</script>

<FormField {id} {label} {hint} {error} {errorBelow}>
  {#snippet children(control)}
    <Input {...control} />
  {/snippet}
</FormField>
