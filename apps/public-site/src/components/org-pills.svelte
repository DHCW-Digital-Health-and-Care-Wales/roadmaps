<script lang="ts">
  import BuildingComplex from "@lucide/svelte/icons/building-complex"
  import Check from "@lucide/svelte/icons/check"
  import MapIcon from "@lucide/svelte/icons/map"
  import { localise, useLanguage, useStrings } from "../i18n"
  import { keepInPlace } from "../lib/focus"
  import { includesAllWales } from "../lib/roadmap-helpers"
  import { setOrgFilter, useSiteState } from "../lib/router.svelte"
  import { NO_ORG_FILTER, type Organisation } from "../lib/types"
  import ContentText from "./content-text.svelte"

  const pill =
    "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium"

  const looks = {
    plain:
      "border-border-strong bg-surface text-ink-700 hover:border-action hover:text-action",
    pressed: "border-heading bg-heading text-white hover:bg-navy",
    // All of Wales while a filter takes all-Wales work in.
    included:
      "border-heading bg-surface-muted text-heading hover:border-action hover:text-action",
  }

  /**
   * The organisations a roadmap item is for. Each is a toggle button: pressing
   * one filters the page to that organisation, and pressing it again shows
   * everything. The card stays where it is on screen while the page changes
   * around it. Plain labels without JavaScript.
   */
  interface Props {
    organisations: readonly Organisation[]
    class?: string
  }

  const { organisations, class: className = "" }: Props = $props()
  const strings = useStrings()
  const language = useLanguage()
  const site = useSiteState()

  function toggle(
    organisation: Organisation,
    event: MouseEvent & { currentTarget: HTMLButtonElement },
  ) {
    const button = event.currentTarget
    keepInPlace(button.closest("[data-filter-card]") ?? button, () => {
      void setOrgFilter(
        organisation.id === site.filter.org?.id
          ? NO_ORG_FILTER
          : {
              org: organisation,
              includeNational: site.filter.includeNational,
            },
      )
    })
    button.focus({ preventScroll: true })
  }
</script>

<p class="flex flex-wrap items-center gap-1.5 {className}">
  <span class="sr-only">{`${strings.filter.organisations} `}</span>
  {#each organisations as organisation (organisation.id)}
    {@const Icon = organisation.national ? MapIcon : BuildingComplex}
    {#if !site.hasJs}
      <span class="{pill} border-border-strong bg-surface text-ink-700">
        <Icon aria-hidden="true" class="h-3 w-3 shrink-0" />
        <ContentText value={organisation.shortName} />
      </span>
    {:else}
      {@const pressed = organisation.id === site.filter.org?.id}
      {@const look = pressed
        ? looks.pressed
        : organisation.national && includesAllWales(site.filter)
          ? looks.included
          : looks.plain}
      <button
        type="button"
        aria-pressed={pressed}
        title={pressed
          ? strings.filter.showAllItemsAgain
          : strings.filter.showOnlyWorkFor({
              organisation: localise(organisation.name, language.lang),
            })}
        onclick={(event: MouseEvent & { currentTarget: HTMLButtonElement }) => {
          toggle(organisation, event)
        }}
        class="{pill} {look} underline-offset-2 hover:underline"
      >
        {#if pressed}
          <Check aria-hidden="true" class="h-3 w-3 shrink-0" />
        {:else}
          <Icon aria-hidden="true" class="h-3 w-3 shrink-0" />
        {/if}
        <span class="sr-only">{strings.filter.byPill}</span>
        <ContentText value={organisation.shortName} />
      </button>
    {/if}
  {/each}
</p>
