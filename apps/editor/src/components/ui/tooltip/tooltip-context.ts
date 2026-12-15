import { getContext, setContext } from "svelte"

const TOOLTIP_PROVIDER_CONTEXT = Symbol("tooltip-provider-context")

export function markTooltipProvider(): void {
  setContext(TOOLTIP_PROVIDER_CONTEXT, true)
}

export function hasTooltipProvider(): boolean {
  return getContext<boolean | undefined>(TOOLTIP_PROVIDER_CONTEXT) === true
}
