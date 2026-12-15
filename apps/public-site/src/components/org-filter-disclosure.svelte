<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down"
  import ListFilter from "@lucide/svelte/icons/list-filter"
  import type { Attachment } from "svelte/attachments"
  import { resolve, useLanguage, useStrings } from "../i18n"
  import { ORG_FILTER_ID, ORG_SELECT_ID } from "../lib/focus"
  import { findOrganisation, ORGANISATIONS } from "../lib/roadmaps"
  import { setOrgFilter, useSiteState } from "../lib/router.svelte"
  import {
    NO_ORG_FILTER,
    ORGANISATION_GROUP_IDS,
    type Organisation,
    type OrgFilter,
  } from "../lib/types"
  import Sentence from "./sentence.svelte"

  const linkText = "underline underline-offset-4 hover:decoration-2"

  /**
   * "Filter by organisation": a quiet disclosure with a dropdown of the
   * organisations in `organisations`, a tick box for all-Wales work, and a
   * button to clear the filter. Used on the landing page and on roadmaps. Needs
   * JavaScript, so it is left out of the prerender.
   */
  interface Props {
    filter: OrgFilter
    /** The organisations to offer, usually those with any work. */
    organisations: readonly Organisation[]
    defaultOpen?: boolean
    /**
     * `end` puts the link and the panel against the right-hand edge, so the link
     * stays above the panel's right edge when it opens. It is for a caller that
     * floats something beside the link, as the roadmap intro floats its back
     * link: the link becomes a block that sits beside the float, and the panel
     * clears it to open underneath at full width.
     */
    align?: "start" | "end"
    class?: string
  }

  const {
    filter,
    organisations,
    defaultOpen = false,
    align = "start",
    class: className = "",
  }: Props = $props()

  const strings = useStrings()
  const language = useLanguage()
  const site = useSiteState()
  const id = $props.id()

  let open = $state(false)
  let initialized = false
  let selectEl: HTMLSelectElement | undefined

  const captureSelect: Attachment<HTMLSelectElement> = (element) => {
    selectEl = element
    return () => {
      selectEl = undefined
    }
  }

  // `filter` starts empty during SSR/initial hydration and hydrates from the
  // URL once `site.hasJs` flips to `true`, so sync `defaultOpen` at that point.
  $effect.pre(() => {
    if (!site.hasJs || initialized) return
    initialized = true
    open = defaultOpen
  })

  const org = $derived(filter.org)
  const includeNational = $derived(filter.includeNational)
  const options = $derived(
    ORGANISATIONS.filter(
      (o) => organisations.some((w) => w.id === o.id) || o.id === org?.id,
    ),
  )
  const end = $derived(align === "end")
  const summarySentence = $derived(
    org
      ? strings.filter.filteredByOrganisation({
          organisation: language.localiseMarked(org.shortName),
        })
      : null,
  )

  function handleSelect(event: Event & { currentTarget: HTMLSelectElement }) {
    const { value } = event.currentTarget
    void setOrgFilter({
      org: findOrganisation(value) ?? null,
      includeNational,
    })
  }

  function handleIncludeNational(
    event: Event & { currentTarget: HTMLInputElement },
  ) {
    if (!org) return
    void setOrgFilter({ org, includeNational: event.currentTarget.checked })
  }

  function handleClear() {
    void setOrgFilter(NO_ORG_FILTER)
    // The button goes, so move focus to the dropdown.
    selectEl?.focus()
  }
</script>

{#if site.hasJs && options.length > 0}
  <details id={ORG_FILTER_ID} bind:open class="group {className}">
    <!-- Icons sit on the first line of text (mt-0.5 centres a 16px icon in
         the 20px line), so they stay beside it when the label wraps. -->
    <summary
      class="{end
        ? 'ml-auto flex w-fit'
        : 'inline-flex'} cursor-pointer list-none items-start gap-1.5 rounded-sm text-sm font-medium text-action [&::-webkit-details-marker]:hidden"
    >
      <ListFilter aria-hidden="true" class="mt-0.5 h-4 w-4 shrink-0" />
      <span class={linkText}>
        {#if summarySentence !== null}
          <Sentence parts={summarySentence} />
        {:else}
          {strings.filter.byOrganisation}
        {/if}
      </span>
      <ChevronDown
        aria-hidden="true"
        class="mt-0.5 h-4 w-4 shrink-0 transition-transform group-open:rotate-180"
      />
    </summary>

    <div
      class="mt-3 max-w-xl rounded-card border border-border bg-surface p-4 {end
        ? 'clear-both ml-auto'
        : ''}"
    >
      <label for={ORG_SELECT_ID} class="block font-medium text-heading">
        {strings.filter.organisation}
      </label>
      <p id={`${id}-org-hint`} class="mt-0.5 text-sm text-ink-700">
        {strings.filter.organisationHint}
      </p>
      <select
        id={ORG_SELECT_ID}
        {@attach captureSelect}
        aria-describedby={`${id}-org-hint`}
        value={org?.id ?? ""}
        onchange={handleSelect}
        class="mt-1 w-full rounded-sm border-2 border-ink-700 bg-surface px-3 py-2 text-base"
      >
        <option value="">{strings.filter.allOrganisations}</option>
        {#each ORGANISATION_GROUP_IDS as group (group)}
          {@const inGroup = options.filter((o) => o.group === group)}
          {#if inGroup.length > 0}
            <optgroup label={strings.organisationGroups[group]}>
              {#each inGroup as o (o.id)}
                {@const resolved = resolve(o.name, language.lang)}
                <option
                  value={o.id}
                  lang={resolved.lang === language.lang
                    ? undefined
                    : resolved.lang}
                >
                  {o.national ? resolved.text : `${resolved.text} (${o.code})`}
                </option>
              {/each}
            </optgroup>
          {/if}
        {/each}
      </select>

      {#if org && !org.national}
        <div class="mt-4 flex items-start gap-3">
          <input
            id={`${id}-all`}
            type="checkbox"
            checked={includeNational}
            onchange={handleIncludeNational}
            aria-describedby={`${id}-all-hint`}
            class="mt-0.5 h-5 w-5 shrink-0 accent-heading"
          />
          <div>
            <label for={`${id}-all`} class="font-medium text-heading">
              {strings.filter.includeAllWales}
            </label>
            <p id={`${id}-all-hint`} class="text-sm text-ink-700">
              {strings.filter.includeAllWalesHint}
            </p>
          </div>
        </div>
      {/if}

      {#if org}
        <p class="mt-4">
          <button
            type="button"
            onclick={handleClear}
            class="text-sm font-medium text-action {linkText}"
          >
            {strings.filter.clearFilter}
          </button>
        </p>
      {/if}
    </div>
  </details>
{/if}
