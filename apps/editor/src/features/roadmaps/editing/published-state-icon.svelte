<script lang="ts">
  import { EyeOff, Globe, type LucideProps } from "@lucide/svelte"

  import type { publishedStateAction } from "./published-state-action"

  const ICONS = { publish: Globe, unpublish: EyeOff } as const

  type PublishedStateIconProps = LucideProps & {
    action: ReturnType<typeof publishedStateAction>
  }

  /** The icon of a `publishedStateAction`: the globe to publish, the crossed eye to unpublish. */
  const { action, ...restProps }: PublishedStateIconProps = $props()

  const Icon = $derived(ICONS[action])
</script>

<Icon {...restProps} />
