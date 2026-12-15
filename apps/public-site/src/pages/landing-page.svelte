<script lang="ts">
  import CategorySection from "../components/category-section.svelte"
  import CategoryTiles from "../components/category-tiles.svelte"
  import FeedbackLink from "../components/feedback-link.svelte"
  import OrgFilterDisclosure from "../components/org-filter-disclosure.svelte"
  import SearchBar from "../components/search-bar.svelte"
  import Sentence from "../components/sentence.svelte"
  import { useLanguage, useStrings } from "../i18n"
  import { openOrgFilter } from "../lib/focus"
  import {
    categorySectionId,
    categoryTiles,
    filterGroups,
    filterRoadmaps,
    organisationsWithWork,
    roadmapsStatus,
  } from "../lib/roadmap-helpers"
  import { setOrgFilter } from "../lib/router.svelte"
  import { NO_ORG_FILTER, type OrgFilter, type Roadmap } from "../lib/types"

  const emptyBox =
    "rounded-card border border-border bg-surface-subtle p-5 font-medium text-ink-700"

  /**
   * Landing page: a short introduction, jump links to each category, a search
   * and an organisation filter that narrow the cards, then more about the
   * roadmaps. Without JavaScript every roadmap is listed.
   */
  interface Props {
    roadmaps: Roadmap[]
    filter: OrgFilter
  }

  const { roadmaps, filter }: Props = $props()
  const language = useLanguage()
  const strings = useStrings()
  let query = $state("")

  const groups = $derived(filterGroups(roadmaps, query, language.lang, filter))
  const shown = $derived(
    groups.reduce((sum, group) => sum + group.roadmaps.length, 0),
  )
  const tiles = $derived(categoryTiles(roadmaps, groups))
  const organisations = $derived(organisationsWithWork(roadmaps))
  const noMatchesSentence = $derived.by(() => {
    if (!filter.org) return null
    const organisation = language.localiseMarked(filter.org.shortName)
    return query.trim()
      ? strings.landing.noMatchesFor({ organisation })
      : strings.landing.noWorkFor({ organisation })
  })

  function showAllOrganisations() {
    void setOrgFilter(NO_ORG_FILTER)
    // The button goes, so move focus to the filter.
    openOrgFilter()
  }
</script>

<section aria-labelledby="landing-title" class="page-intro">
  <div class="mx-auto max-w-content">
    <h1
      id="landing-title"
      tabindex="-1"
      class="text-3xl font-bold text-heading sm:text-4xl"
    >
      {strings.landing.title}
    </h1>
    <p class="mt-4 max-w-3xl text-lg leading-relaxed text-ink-900">
      {strings.landing.intro}
    </p>
    <CategoryTiles {tiles} />
  </div>
</section>

<div class="page-body">
  <div class="mx-auto flex max-w-content flex-col gap-(--block-gap)">
    {#if roadmaps.length > 0}
      <SearchBar bind:query>
        {#snippet status(announcedQuery: string)}
          <Sentence
            parts={roadmapsStatus(
              filterRoadmaps(roadmaps, announcedQuery, language.lang, filter)
                .length,
              roadmaps.length,
              announcedQuery,
              filter,
              strings,
              language.lang,
            )}
          />
        {/snippet}
        <OrgFilterDisclosure
          {filter}
          {organisations}
          defaultOpen={Boolean(filter.org)}
          class="mt-4"
        />
      </SearchBar>

      {#each groups as group (categorySectionId(group.category))}
        <CategorySection {group} {filter} />
      {/each}

      {#if shown === 0}
        {#if noMatchesSentence === null}
          <p class={emptyBox}>{strings.landing.noMatches}</p>
        {:else}
          <div class={emptyBox}>
            <p><Sentence parts={noMatchesSentence} /></p>
            <button
              type="button"
              onclick={showAllOrganisations}
              class="mt-3 text-action underline underline-offset-4 hover:decoration-2"
            >
              {strings.landing.showAllOrganisations}
            </button>
          </div>
        {/if}
      {/if}
    {:else}
      <p class={emptyBox}>{strings.landing.noRoadmaps}</p>
    {/if}

    <section aria-labelledby="about-roadmaps-heading" class="max-w-3xl">
      <h2 id="about-roadmaps-heading" class="text-2xl font-bold text-heading">
        {strings.landing.aboutHeading}
      </h2>
      <div class="mt-4 space-y-4 leading-relaxed text-ink-900">
        <p>{strings.landing.aboutOpen}</p>
        <p>{strings.landing.aboutBeta}</p>
        <p>{strings.landing.aboutFeedback}</p>
        <p><FeedbackLink /></p>
      </div>
    </section>
  </div>
</div>
