<script lang="ts">
  // Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils, and draws with
  // the theme's tokens: body-xs text in the page's own colours reversed, 4px corners, the
  // popup shadow, no arrow (its upstream radius and offsets are values the locked theme
  // rejects) and no zoom, only the fade the menus have, stilled under reduced motion by
  // `globals.css`.
  // A tooltip repeats a name the trigger already has, so it is for sight only: never the
  // only place a name is.
  import { Tooltip as TooltipPrimitive } from "bits-ui"

  import { markTooltipProvider } from "./tooltip-context"

  const {
    delayDuration = 0,
    children,
    ...restProps
  }: TooltipPrimitive.ProviderProps = $props()

  markTooltipProvider()
</script>

<TooltipPrimitive.Provider {delayDuration} {...restProps}>
  {@render children?.()}
</TooltipPrimitive.Provider>
