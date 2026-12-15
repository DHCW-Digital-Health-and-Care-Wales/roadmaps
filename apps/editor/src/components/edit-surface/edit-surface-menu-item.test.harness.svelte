<svelte:options runes={true} />

<script lang="ts">
  import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuTrigger,
  } from "@/components/ui/dropdown-menu"

  import { provideEditSurface } from "./edit-surface-context.svelte.ts"
  import EditSurfaceMenuItem from "./edit-surface-menu-item.svelte"
  import EditSurfaceProbe from "./edit-surface-probe.test.harness.svelte"

  provideEditSurface()
</script>

<EditSurfaceProbe />
<DropdownMenu>
  <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
  <DropdownMenuContent>
    <EditSurfaceMenuItem />
  </DropdownMenuContent>
</DropdownMenu>
