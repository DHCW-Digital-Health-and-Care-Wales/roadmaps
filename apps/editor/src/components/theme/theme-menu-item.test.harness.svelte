<svelte:options runes={true} />

<script lang="ts">
  import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuTrigger,
  } from "@/components/ui/dropdown-menu"

  import { provideTheme } from "./theme-context.svelte.ts"
  import ThemeMenuItem from "./theme-menu-item.svelte"

  provideTheme()
</script>

<DropdownMenu>
  <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
  <DropdownMenuContent>
    <ThemeMenuItem />
  </DropdownMenuContent>
</DropdownMenu>
