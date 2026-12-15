<script lang="ts">
  // Pinned, a header over two fifths of the screen scrolls. It may hold nothing focusable,
  // so it is then a stop in the tab order (CHO-026), first in the dialog, so focus starts
  // on it as the dialog opens: a region named by its title, with the `focus-ring`, that
  // the arrow keys scroll. A header that fits is no stop.
  //
  // The pinned popup clips the ring's outline at its top and sides, so a header that
  // scrolls stands 3px inside them: as much less top padding and height, so its text, its
  // foot and the point at which it scrolls stay where they were (a change there would make
  // it stop and start scrolling as it measured itself). Its ring shows whole.
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  import { useScrollableRegionFocus } from "../use-scrollable-region-focus"
  import { setDialogHeaderTitleContext } from "./dialog-context"

  type DialogHeaderProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    class?: string | undefined
    children?: Snippet
  }

  const {
    class: className,
    children,
    ...restProps
  }: DialogHeaderProps = $props()

  let titleId = $state<string | undefined>(undefined)

  setDialogHeaderTitleContext((id) => {
    titleId = id
  })

  const region = useScrollableRegionFocus()
</script>

<div
  data-slot="dialog-header"
  class={cn(
    "flex flex-col gap-2 text-left outline-none focus-visible:focus-ring pinned:max-h-[40dvh] pinned:shrink-0 pinned:overflow-y-auto pinned:border-b pinned:border-border pinned:px-6 pinned:pt-6 pinned:pb-4 pinned:has-[+[data-slot=dialog-footer]]:border-b-0",
    region.current &&
      "pinned:mx-0.75 pinned:mt-0.75 pinned:max-h-[calc(40dvh-3px)] pinned:px-5.25 pinned:pt-5.25",
    className,
  )}
  {...region.current}
  aria-labelledby={region.current ? titleId : undefined}
  {...restProps}
  {@attach region.attach}
>
  {@render children?.()}
</div>
