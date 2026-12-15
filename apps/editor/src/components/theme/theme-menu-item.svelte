<script lang="ts">
  import { Moon, Sun } from "@lucide/svelte"

  import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
  import { useTranslation } from "@/i18n"

  import { useTheme } from "./use-theme"

  /**
   * A menu item that switches between light and dark; the label names the theme it
   * switches to. It closes the menu, which hands focus back to its trigger.
   */
  const { t } = useTranslation()
  const themeState = useTheme()
  const isDark = $derived(themeState.theme === "dark")
</script>

<DropdownMenuItem
  onSelect={() => {
    themeState.setTheme(isDark ? "light" : "dark")
  }}
>
  {#if isDark}
    <Sun aria-hidden="true" />
  {:else}
    <Moon aria-hidden="true" />
  {/if}
  {t(isDark ? "theme.switchToLight" : "theme.switchToDark")}
</DropdownMenuItem>
