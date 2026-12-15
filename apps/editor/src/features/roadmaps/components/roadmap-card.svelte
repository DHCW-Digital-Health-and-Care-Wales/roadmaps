<script lang="ts">
  import { ChevronRight, UserCheck } from "@lucide/svelte"

  import { Badge } from "@/components/ui/badge"
  import { Skeleton } from "@/components/ui/skeleton"
  import { localise } from "@/domain/roadmap/localised-text"
  import { formatCalendarDate, useLanguage, useTranslation } from "@/i18n"

  import ChangedTag from "../editing/changed-tag.svelte"
  import { countChanges } from "../editing/pending-changes"
  import { useRoadmapChanges } from "../editing/pending-changes-context.svelte.ts"
  import { publishAction } from "../editing/pending-changes-store"
  import { useContent } from "../hooks/use-content.svelte.ts"
  import { leadNames } from "../lead-names"
  import { useWorkspaceLinks } from "../navigation/workspace-links.svelte.ts"
  import ContentText from "./content-text.svelte"
  import ListMismatchBadges from "./list-mismatch-badges.svelte"
  import NotPublishedBadge from "./not-published-badge.svelte"
  import type { RoadmapCardProps } from "./roadmap-card-types"
  import RoadmapSwatch from "./roadmap-swatch.svelte"

  /** The most leads a card names; the rest are counted (STY-170 D17). */
  const CARD_NAMED_LEADS = { max: 2 }

  /**
   * A roadmap as DHCW's clickable card: square, bordered, with a grey bar under it, an
   * underlined link-blue title and a chevron. The whole card is one link to its detail page.
   * The link is named by the title alone; what else the card shows is its description for
   * screen readers.
   * Only what the roadmap has is shown, no empty labels, a badge while it is out of step
   * with the family or category list (STY-027 S4, S8), and a marker while it has pending
   * changes (STY-025 S7). Long titles wrap to two lines and the summary to three;
   * the link's tooltip keeps the full title. On request, it names its family and tags a
   * roadmap the reader may edit (`tagsAssigned`, `showsFamily`). Where leads are assigned,
   * its footer names them, two at most, the reader marked, in place of the public product
   * lead: a skeleton while they load, which describes nothing, and no line once they
   * can't be read (STY-170 D17, D18).
   */
  const {
    roadmap,
    tagsAssigned = false,
    showsFamily = false,
    leads,
  }: RoadmapCardProps = $props()

  const translation = useTranslation()
  const links = useWorkspaceLinks()
  const language = useLanguage()
  const content = useContent()
  const id = $props.id()
  const changes = useRoadmapChanges(() => roadmap.id)

  const changed = $derived(countChanges(changes.current) > 0)
  const title = $derived(localise(roadmap.title, language.current))
  const family = $derived(
    showsFamily && roadmap.family ? content(roadmap.family) : null,
  )
  const assigned = $derived(tagsAssigned && roadmap.canEdit)
  const category = $derived(roadmap.category ? content(roadmap.category) : null)
  const status = $derived(
    roadmap.statusLabel ? content(roadmap.statusLabel) : null,
  )
  const summary = $derived(
    roadmap.serviceDescription ? content(roadmap.serviceDescription) : null,
  )
  // Where leads are assigned, they stand in for the public product lead (STY-170 D8).
  const productLead = $derived(leads === undefined ? roadmap.productLead : null)
  const named = $derived(
    leads?.kind === "read"
      ? leadNames(leads.leads, leads.personId, translation.t, CARD_NAMED_LEADS)
      : null,
  )
  const updated = $derived(
    roadmap.lastUpdated === null
      ? null
      : (formatCalendarDate(roadmap.lastUpdated, translation.t) ?? null),
  )

  // Which parts the roadmap has. Each is its own description, so a screen reader pauses
  // between them; the keys are the suffixes of the ids the template gives the parts.
  const has = $derived({
    family: family !== null,
    category: category !== null,
    status: status !== null,
    outOfStep: roadmap.outOfStep,
    familyNotListed: roadmap.familyNotListed,
    notPublished: !roadmap.published,
    assigned,
    changes: changed,
    summary: summary !== null,
    productLead: productLead !== null,
    leads: named !== null,
    updated: updated !== null,
  })
  const hasHeader = $derived(
    has.family ||
      has.category ||
      has.status ||
      has.outOfStep ||
      has.familyNotListed ||
      has.notPublished ||
      has.assigned ||
      has.changes,
  )
  const hasFooter = $derived(
    has.productLead || has.leads || leads?.kind === "loading" || has.updated,
  )
  const describedBy = $derived(
    Object.entries(has)
      .filter(([, present]) => present)
      .map(([part]) => `${id}-${part}`),
  )
</script>

<div
  class="group relative flex h-full min-h-18 items-stretch gap-3.5 border bg-card p-4 text-card-foreground shadow-card-bar hover:border-input has-focus-visible:focus-ring"
>
  <RoadmapSwatch colour={roadmap.colour} />
  <div class="flex min-w-0 flex-1 flex-col gap-2">
    <!--
      The link is the title alone, stretched over the whole card, so its name is the
      visible label (WCAG 2.5.3) and the rest of the card is its description.
    -->
    <a
      href={links.current.roadmap(roadmap.id)}
      {title}
      aria-describedby={describedBy.length > 0
        ? describedBy.join(" ")
        : undefined}
      class="line-clamp-2 text-heading-xs wrap-anywhere text-link underline outline-none after:absolute after:inset-0 hover:text-link-hover hover:no-underline"
    >
      <ContentText value={roadmap.title} />
    </a>
    <!-- Read as the link's description, not a second time as content. -->
    <div aria-hidden="true" class="flex flex-1 flex-col gap-2">
      {#if hasHeader}
        <div
          class="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-body-xs text-muted-foreground"
        >
          {#if family !== null}
            <!--
              A line of its own on a phone, where the category's dot goes;
              a long word breaks rather than scroll the page sideways.
            -->
            <span
              id={`${id}-family`}
              lang={family.lang}
              class="font-bold wrap-anywhere text-foreground max-sm:basis-full"
            >
              {family.text}
            </span>
            {#if category !== null}
              <span class="max-sm:hidden">·</span>
            {/if}
          {/if}
          {#if category !== null}
            <span id={`${id}-category`} lang={category.lang}>
              {category.text}
            </span>
          {/if}
          {#if status !== null}
            <Badge id={`${id}-status`} lang={status.lang} variant="neutral">
              {status.text}
            </Badge>
          {/if}
          <ListMismatchBadges {roadmap} {id} />
          {#if !roadmap.published}
            <NotPublishedBadge id={`${id}-notPublished`} />
          {/if}
          {#if assigned}
            <Badge id={`${id}-assigned`} variant="success">
              <UserCheck data-icon="inline-start" aria-hidden="true" />
              {translation.t("roadmaps.assignedToYou")}
            </Badge>
          {/if}
          {#if changed}
            <ChangedTag
              id={`${id}-changes`}
              label={translation.t(
                `roadmaps.publish.marker.${publishAction(roadmap)}`,
              )}
            />
          {/if}
        </div>
      {/if}
      {#if summary !== null}
        <p
          id={`${id}-summary`}
          lang={summary.lang}
          class="line-clamp-3 text-body-xs text-pretty text-muted-foreground"
        >
          {summary.text}
        </p>
      {/if}
      {#if hasFooter}
        <div
          class="mt-auto flex flex-col gap-0.5 pt-1 text-body-xs text-muted-foreground"
        >
          {#if productLead !== null}
            <span id={`${id}-productLead`} class="wrap-anywhere">
              {translation.t("roadmaps.facts.productLead", {
                name: productLead,
              })}
            </span>
          {/if}
          {#if named !== null}
            <span id={`${id}-leads`} class="wrap-anywhere">
              {translation.t("roadmaps.facts.assignedLeads", { names: named })}
            </span>
          {/if}
          {#if leads?.kind === "loading"}
            <Skeleton aria-hidden="true" class="my-0.5 h-4 w-48 max-w-full" />
          {/if}
          {#if updated !== null}
            <span id={`${id}-updated`}>
              {translation.t("roadmaps.facts.updated", { date: updated })}
            </span>
          {/if}
        </div>
      {/if}
    </div>
  </div>
  <!-- DHCW's chevron: a link-blue circle, which turns with the title on hover. -->
  <span
    aria-hidden="true"
    class="flex size-6 shrink-0 items-center justify-center rounded-full bg-link text-background group-hover:bg-link-hover"
  >
    <ChevronRight class="size-4" />
  </span>
</div>
