<script lang="ts" module>
  import type { NavigationForm } from "./navigation-entry-shared"

  export interface OrganisationBandProps {
    form: NavigationForm
  }
</script>

<script lang="ts">
  import { BuildingComplex } from "@lucide/svelte"

  import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
  } from "@/components/ui/tooltip"
  import { useTranslation } from "@/i18n"

  import ShownText from "../components/shown-text.svelte"
  import { useContent } from "../hooks/use-content.svelte.ts"
  import { useWorkspaceTenant } from "./workspace-links.svelte.ts"

  /** A short slug reads as a monogram in the rail (`DHCW`); any other is an icon (D19). */
  function monogramOf(tenantSlug: string): string | null {
    return tenantSlug.length <= 4 && !tenantSlug.includes("-")
      ? tenantSlug.toUpperCase()
      : null
  }

  /**
   * Whose workspace this is, at the top of the navigation (STY-109 Design 1A): the
   * organisation's name in full, or in a rail a monogram or an icon, its name in a tooltip
   * and for a screen reader. Nothing in Sheets mode. `EPC-030` turns it into the tenant
   * switcher.
   */
  const { form }: OrganisationBandProps = $props()

  const translation = useTranslation()
  const content = useContent()
  const tenant = useWorkspaceTenant()

  const shownName = $derived(
    tenant.current ? content(tenant.current.name) : null,
  )
  const monogram = $derived(
    tenant.current ? monogramOf(tenant.current.tenantSlug) : null,
  )
</script>

{#if tenant.current && shownName}
  {#if form === "rail"}
    <div class="flex justify-center border-b border-sidebar-border px-1 py-3">
      <Tooltip>
        <TooltipTrigger>
          {#snippet child({ props })}
            <p
              {...props}
              class="flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-sidebar-border px-1 text-body-xs font-bold"
            >
              {#if monogram === null}
                <BuildingComplex aria-hidden="true" class="size-4" />
              {:else}
                <span aria-hidden="true">{monogram}</span>
              {/if}
              <span class="sr-only">
                {translation.t("layout.navigation.organisation")}:
                <ShownText content={shownName} />
              </span>
            </p>
          {/snippet}
        </TooltipTrigger>
        <TooltipContent side="right">
          <ShownText content={shownName} />
        </TooltipContent>
      </Tooltip>
    </div>
  {:else}
    <div class="flex flex-col gap-0.5 border-b border-sidebar-border px-4 py-3">
      <p class="text-body-xs">
        {translation.t("layout.navigation.organisation")}
      </p>
      <p class="flex items-start gap-2 text-body font-bold wrap-anywhere">
        <BuildingComplex aria-hidden="true" class="mt-0.5 size-4 shrink-0" />
        <ShownText content={shownName} />
      </p>
    </div>
  {/if}
{/if}
