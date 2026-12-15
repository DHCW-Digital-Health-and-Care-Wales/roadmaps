<script lang="ts" module>
  import type { Snippet } from "svelte"

  import type { NavigationEntryShape } from "./navigation-entry-shared"

  export interface NavigationEntryItemProps extends NavigationEntryShape {
    /**
     * Renders the entry element (`<a>`, `<span>`, or `<button>`) around its label, merging
     * any `triggerProps` supplied by `TooltipTrigger` in rail mode.
     */
    around: Snippet<[label: Snippet, triggerProps: Record<string, unknown>]>
  }
</script>

<script lang="ts">
  import { ListFilter } from "@lucide/svelte"

  import UnpublishedDot from "@/components/layout/unpublished-dot.svelte"
  import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
  } from "@/components/ui/tooltip"
  import { Trans } from "@/i18n"
  import { cn } from "@/lib/utils"

  import ShownText from "../components/shown-text.svelte"
  import RoadmapSwatch from "../components/roadmap-swatch.svelte"
  import { dotClasses, entryClasses } from "./navigation-entry-shared"

  /**
   * One destination's list entry: its mark and name in full; in a rail its mark, with its
   * name in a tooltip as it is pointed at or focused.
   */
  const {
    rail,
    name: entryName,
    nameLang,
    mark,
    around,
  }: NavigationEntryItemProps = $props()

  const EMPTY_PROPS: Record<string, unknown> = {}
</script>

{#snippet spoken()}
  {#if "unpublished" in mark && mark.unpublished}
    <Trans i18nKey="roadmaps.navigation.changed">
      {#snippet name()}
        <ShownText content={{ text: entryName, lang: nameLang }} />
      {/snippet}
    </Trans>
  {:else}
    <ShownText content={{ text: entryName, lang: nameLang }} />
  {/if}
{/snippet}

{#snippet label()}
  {#if "icon" in mark}
    {@const Icon = mark.icon}
    <Icon aria-hidden="true" /><span
      class={rail ? "sr-only" : "min-w-0 wrap-break-word"}
    >
      {entryName}
    </span>
  {:else if "count" in mark}
    {#if rail}
      <span
        aria-hidden="true"
        class="inline-grid size-8 place-items-center rounded-full border border-sidebar-border text-body-xs font-bold"
      >
        {mark.count}
      </span><span class="sr-only">{entryName}</span>
    {:else}
      <UnpublishedDot class={dotClasses} /><span
        class="min-w-0 wrap-break-word"
      >
        {entryName}
      </span>{#if mark.narrows}<ListFilter
          aria-hidden="true"
          class="ms-auto size-4 shrink-0"
        />{/if}
    {/if}
  {:else}
    {@const unpublished = mark.unpublished === true}
    {@const found = mark.found ?? null}
    <RoadmapSwatch colour={mark.colour} />{#if rail}<span
        class="text-body-xs font-bold"
      >
        {mark.initials}
      </span> <span class="sr-only">{@render spoken()}</span>{:else}<span
        lang={nameLang}
        aria-hidden={unpublished || undefined}
        class="min-w-0 wrap-break-word"
      >
        {#if found}{entryName.slice(0, found.start)}<span
            class="underline decoration-2 underline-offset-3"
          >
            {entryName.slice(found.start, found.end)}
          </span>{entryName.slice(found.end)}{:else}{entryName}{/if}
      </span>{#if unpublished}<span class="sr-only">
          {@render spoken()}
        </span>{/if}{/if}{#if unpublished}<UnpublishedDot
        class={cn(dotClasses, rail ? "absolute top-1.5 right-1.5" : "ms-auto")}
      />{/if}
  {/if}
{/snippet}

<li class={entryClasses}>
  {#if rail}
    <Tooltip>
      <TooltipTrigger>
        {#snippet child({ props }: { props: Record<string, unknown> })}
          {@render around(label, props)}
        {/snippet}
      </TooltipTrigger>
      <TooltipContent side="right">
        {@render spoken()}
      </TooltipContent>
    </Tooltip>
  {:else}
    {@render around(label, EMPTY_PROPS)}
  {/if}
</li>
