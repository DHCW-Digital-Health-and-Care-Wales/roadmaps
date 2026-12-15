<script lang="ts">
  import { Button } from "../button"
  import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./index"

  const {
    mode,
    onOpenChange,
  }: {
    mode: "controlled" | "uncontrolled"
    onOpenChange?: (open: boolean) => void
  } = $props()

  let open = $state(false)
</script>

{#if mode === "controlled"}
  <Collapsible
    {open}
    onOpenChange={(next: boolean) => {
      open = next
    }}
  >
    {#snippet child({ props })}
      <section {...props} aria-label="Product details">
        <CollapsibleTrigger>
          {#snippet child({ props: triggerProps })}
            <Button {...triggerProps} variant="subtle">Product details</Button>
          {/snippet}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <p>What Product A does.</p>
        </CollapsibleContent>
      </section>
    {/snippet}
  </Collapsible>
{:else}
  <Collapsible {onOpenChange}>
    <CollapsibleTrigger>Toggle details</CollapsibleTrigger>
    <CollapsibleContent>
      <p>Uncontrolled body</p>
    </CollapsibleContent>
  </Collapsible>
{/if}
