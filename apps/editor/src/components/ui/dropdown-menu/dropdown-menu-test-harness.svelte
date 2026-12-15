<script lang="ts">
  import { Button } from "../button"
  import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
  } from "./index"

  const {
    onOpenChangeComplete,
    onMenuAction,
    onDisabledAction,
    onRadioSelect,
  }: {
    onOpenChangeComplete?: (open: boolean) => void
    onMenuAction?: () => void
    onDisabledAction?: () => void
    onRadioSelect?: (value: string) => void
  } = $props()

  let menuValue = $state("en")
</script>

<DropdownMenu {onOpenChangeComplete}>
  <DropdownMenuTrigger>
    {#snippet child({ props })}
      <Button {...props} variant="secondary">Options</Button>
    {/snippet}
  </DropdownMenuTrigger>
  <DropdownMenuContent align="end">
    <DropdownMenuGroup>
      <DropdownMenuLabel>Actions</DropdownMenuLabel>
      <DropdownMenuItem
        onclick={() => {
          onMenuAction?.()
        }}
      >
        Refresh
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled
        onclick={() => {
          onDisabledAction?.()
        }}
      >
        Disabled action
      </DropdownMenuItem>
      <DropdownMenuItem variant="destructive">Remove</DropdownMenuItem>
    </DropdownMenuGroup>
    <DropdownMenuSeparator />
    <DropdownMenuGroup>
      <DropdownMenuLabel>Language</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={menuValue}>
        <DropdownMenuRadioItem
          value="en"
          closeOnClick
          onclick={() => {
            menuValue = "en"
            onRadioSelect?.("en")
          }}
        >
          English
        </DropdownMenuRadioItem>
        <DropdownMenuRadioItem
          value="cy"
          closeOnClick
          onclick={() => {
            menuValue = "cy"
            onRadioSelect?.("cy")
          }}
        >
          Cymraeg
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  </DropdownMenuContent>
</DropdownMenu>
