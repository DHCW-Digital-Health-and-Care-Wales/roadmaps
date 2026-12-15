<script lang="ts" module>
  import type { Snippet } from "svelte"

  export interface FieldErrorProps {
    /** For the `aria-describedby` of what the message is about. */
    id: string
    /** What is wrong, as an instruction (pass either `message` or `children`). */
    message?: string | undefined
    children?: Snippet | undefined
  }
</script>

<script lang="ts">
  import { useTranslation } from "@/i18n"

  const { id, message, children }: FieldErrorProps = $props()
  const translation = useTranslation()
</script>

<!-- What is wrong with a form's field, said at the field. -->
<p {id} class="font-bold text-destructive">
  <span class="sr-only">{translation.t("roadmaps.edit.errorPrefix")}</span>
  {#if children}{@render children()}{:else if message}{message}{/if}
</p>
