<script lang="ts" module>
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  export interface GateCardProps extends Omit<
    HTMLAttributes<HTMLElement>,
    "class" | "children"
  > {
    class?: string | undefined
    children?: Snippet | undefined
  }
</script>

<script lang="ts">
  import { cn } from "@/lib/utils"

  /**
   * The header-only shell's centred card (STY-109 Design 2B): one column, 520px at most,
   * with DHCW's card bar, holding sign-in, a refusal or what follows a sign-in.
   */
  const { class: className, children, ...restProps }: GateCardProps = $props()
</script>

<section
  data-slot="gate-card"
  class={cn(
    "mx-auto flex w-full max-w-130 flex-col gap-4 border bg-card p-6 text-card-foreground shadow-card-bar sm:p-8",
    className,
  )}
  {...restProps}
>
  {@render children?.()}
</section>
