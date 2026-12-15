<script lang="ts">
  import { Button } from "../button"
  import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
  } from "./index"

  const { mode }: { mode: "standalone" | "provider" } = $props()
</script>

{#if mode === "standalone"}
  <Tooltip>
    <TooltipTrigger>
      {#snippet child({ props })}
        <Button {...props} variant="ghost" aria-label="Add more details">
          +
        </Button>
      {/snippet}
    </TooltipTrigger>
    <TooltipContent>Add more details</TooltipContent>
  </Tooltip>
{:else}
  <TooltipProvider>
    <Tooltip>
      <TooltipTrigger>
        {#snippet child({ props })}
          <Button {...props} variant="ghost" aria-label="Product B roadmap">
            B
          </Button>
        {/snippet}
      </TooltipTrigger>
      <TooltipContent>Product B roadmap</TooltipContent>
    </Tooltip>
  </TooltipProvider>
{/if}
