<script lang="ts" module>
  import type { Organisation } from "@/domain/roadmap/organisation"

  export interface OrganisationsSectionProps {
    organisations: readonly Organisation[]
  }
</script>

<script lang="ts">
  import { BuildingComplex } from "@lucide/svelte"

  import { localise } from "@/domain/roadmap/localised-text"
  import { Trans, useLanguage, useTranslation } from "@/i18n"

  import ContentText from "../components/content-text.svelte"
  import { sortOrganisations } from "../sort-organisations"

  /**
   * The organisations an item can be for, each by full name and code, read-only (STY-033):
   * they can't be changed here. All Wales first, then by the full name in the interface's
   * language (ADR-014).
   */
  const { organisations }: OrganisationsSectionProps = $props()

  const translation = useTranslation()
  const language = useLanguage()
  const sorted = $derived(
    sortOrganisations(
      organisations,
      ({ name }: Organisation) => localise(name, language.current),
      language.current,
    ),
  )
</script>

<section aria-labelledby="organisations-heading" class="flex flex-col gap-4">
  <div class="flex flex-col gap-1.5">
    <h2 id="organisations-heading" class="text-heading-l">
      <span class="inline-flex items-center gap-1.5">
        <BuildingComplex aria-hidden="true" class="size-[1em] shrink-0" /><span>
          {translation.t("roadmaps.families.organisations.heading")}
        </span>
      </span>
    </h2>
    <p class="text-muted-foreground">
      {translation.t("roadmaps.families.organisations.description")}
    </p>
  </div>
  {#if sorted.length > 0}
    <ul class="flex list-disc flex-col gap-1.5 pl-5">
      {#each sorted as organisation (organisation.id)}
        <li>
          <Trans
            i18nKey="roadmaps.families.organisations.entry"
            values={{ code: organisation.code }}
          >
            {#snippet name()}
              <ContentText value={organisation.name} />
            {/snippet}
          </Trans>
        </li>
      {/each}
    </ul>
  {:else}
    <p>{translation.t("roadmaps.families.organisations.none")}</p>
  {/if}
</section>
