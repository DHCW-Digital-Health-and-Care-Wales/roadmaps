<script lang="ts" module>
  export interface WaitingProps {
    label: string
  }
</script>

<script lang="ts">
  import { LoaderCircle } from "@lucide/svelte"

  /** A calm, centred "waiting" line, announced politely. */
  const { label }: WaitingProps = $props()
</script>

<p
  role="status"
  class="mx-auto flex items-center gap-2 py-8 text-body text-muted-foreground"
>
  <LoaderCircle aria-hidden="true" class="size-5 animate-spin" />
  {label}
</p>
