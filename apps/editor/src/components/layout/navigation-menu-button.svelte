<script lang="ts">
  import { Menu } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import { SheetTrigger } from "@/components/ui/sheet"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import { useNavigationDrawer } from "./navigation-drawer-context"
  import UnpublishedDot from "./unpublished-dot.svelte"
  import { useUnpublishedRoadmaps } from "./unpublished-roadmaps-context"

  export interface NavigationMenuButtonProps {
    /** `header` on the navy top bar, `secondary` on the page. */
    variant: "header" | "secondary"
  }

  /**
   * The button that opens the navigation's drawer, where the shell has one (narrower than
   * a desktop); elsewhere nothing. The shell's top bar starts with one, and a roadmap's
   * sticky strip with another once stuck (STY-054 D8, D9): closing the drawer returns
   * focus to the one that opened it. While any roadmap has unpublished changes it carries a
   * dot and its name says how many (STY-055 D4), since the drawer hides the navigation's
   * own count.
   */
  const { variant }: NavigationMenuButtonProps = $props()
  const { t } = useTranslation()
  const drawer = useNavigationDrawer()
  const unpublished = useUnpublishedRoadmaps()
</script>

{#if drawer.current}
  <SheetTrigger handle={drawer.current}>
    {#snippet child({ props })}
      <Button
        {...props}
        {variant}
        size={variant === "header" ? "icon-sm" : "icon"}
        class="relative"
      >
        <Menu aria-hidden="true" />
        {#if unpublished.current > 0}
          <!-- The ring cuts the dot from the button, whose colour it stands on. -->
          <UnpublishedDot
            class={cn(
              "absolute top-1 right-1 size-2.5 ring-2",
              variant === "header"
                ? "bg-focus ring-header group-focus-visible/button:bg-focus-foreground"
                : "bg-status-info-border ring-background",
            )}
          />
        {/if}
        <span class="sr-only">
          {unpublished.current > 0
            ? t("layout.navigation.menuUnpublished", {
                roadmaps: unpublished.current,
              })
            : t("layout.navigation.menu")}
        </span>
      </Button>
    {/snippet}
  </SheetTrigger>
{/if}
