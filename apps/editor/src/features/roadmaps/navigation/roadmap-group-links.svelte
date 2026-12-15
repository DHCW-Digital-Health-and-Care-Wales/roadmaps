<script lang="ts" module>
  import type { RoadmapGroup } from "../group-roadmaps"

  export interface RoadmapGroupLinksProps {
    group: RoadmapGroup
    /** The family's name names the list: shown in full, not in a rail. */
    named: boolean
    rail: boolean
    /** The roadmaps with unpublished changes, by id. */
    changed: ReadonlySet<string>
    /** What the search compares (`searchKey`), underlined where a title holds it. */
    searchKey: string
    /** The family's name is a button that closes its list, rather than a heading. */
    closable: boolean
    /** Its list is put away; only while `closable`. */
    closed: boolean
    onToggle: () => void
  }
</script>

<script lang="ts">
  import { ChevronDown, ChevronRight } from "@lucide/svelte"

  import UnpublishedDot from "@/components/layout/unpublished-dot.svelte"
  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import { useContent } from "../hooks/use-content.svelte.ts"
  import { useGroupName } from "../hooks/use-group-name.svelte.ts"
  import { AS_PLAIN_WORDS } from "../plain-words"
  import { findIn } from "./narrow-roadmaps"
  import NavigationLink from "./navigation-link.svelte"
  import { roadmapInitials } from "./roadmap-initials"
  import { useWorkspaceLinks } from "./workspace-links.svelte.ts"

  /**
   * One family's roadmaps, in a list named for the family: under its button while the
   * families can close, put away while it is closed, and else under a plain heading.
   */
  const {
    group,
    named,
    rail,
    changed,
    searchKey,
    closable,
    closed,
    onToggle,
  }: RoadmapGroupLinksProps = $props()

  const translation = useTranslation()
  const links = useWorkspaceLinks()
  const content = useContent()
  const groupName = useGroupName()
  const uid = $props.id()
  const nameId = `${uid}-name`
  const listId = `${uid}-list`

  const name = $derived(groupName(group))
  // A closed family keeps a dot while a roadmap inside has unpublished changes (S2).
  const unpublished = $derived(
    closed && group.roadmaps.some((roadmap) => changed.has(roadmap.id)),
  )
</script>

<div class="flex flex-col gap-1">
  {#if closable}
    <Button
      variant="navigation"
      size="sm"
      aria-expanded={!closed}
      aria-controls={closed ? undefined : listId}
      aria-label={unpublished
        ? translation.t("roadmaps.navigation.changed", {
            name: name.text,
            ...AS_PLAIN_WORDS,
          })
        : undefined}
      onclick={onToggle}
      class="h-auto min-h-8 w-full justify-start gap-2 py-1 text-start font-bold whitespace-normal"
    >
      <span id={nameId} lang={name.lang} class="min-w-0 wrap-anywhere">
        {name.text}
      </span>
      {#if unpublished}
        <!-- As an entry's dot (`dotClasses`), the button being the group in focus. -->
        <UnpublishedDot
          class="bg-focus group-focus-visible/button:bg-focus-foreground"
        />
      {/if}
      {#if closed}
        <ChevronRight aria-hidden="true" class="ms-auto" />
      {:else}
        <ChevronDown aria-hidden="true" class="ms-auto" />
      {/if}
    </Button>
  {:else if named}
    <!-- The list's name: read with the list, not again before it. -->
    <p
      id={nameId}
      lang={name.lang}
      aria-hidden="true"
      class={cn("px-2 text-body-xs font-bold wrap-anywhere", rail && "sr-only")}
    >
      {name.text}
    </p>
  {/if}
  {#if !closed}
    <ul
      id={listId}
      aria-labelledby={named ? nameId : undefined}
      class="flex flex-col gap-1"
    >
      {#each group.roadmaps as roadmap (roadmap.id)}
        {@const shown = content(roadmap.title)}
        <NavigationLink
          href={links.current.roadmap(roadmap.id)}
          {rail}
          name={shown.text}
          nameLang={shown.lang}
          mark={{
            colour: roadmap.colour,
            initials: roadmapInitials(shown.text),
            unpublished: changed.has(roadmap.id),
            found: findIn(shown.text, searchKey),
          }}
        />
      {/each}
    </ul>
  {/if}
</div>
