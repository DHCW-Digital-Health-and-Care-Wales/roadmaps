<script lang="ts">
  import { ChevronDown } from "@lucide/svelte"
  import type { Snippet } from "svelte"

  import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
  } from "@/components/ui/collapsible"
  import type { LocalisedText } from "@/domain/roadmap/localised-text"
  import type { Roadmap } from "@/domain/roadmap/roadmap"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import ChangedTag from "../editing/changed-tag.svelte"
  import { useContent } from "../hooks/use-content.svelte.ts"
  import RoadmapFacts from "./roadmap-facts.svelte"
  import RoadmapSwatch from "./roadmap-swatch.svelte"

  type ProductDetailsField =
    "vision" | "serviceDescription" | "family" | "category"

  interface ProductDetailsProps {
    /** The roadmap as shown, pending edits applied. */
    roadmap: Roadmap
    /** The details have a pending change, tagged "Changed" while they are closed. */
    changed?: boolean | undefined
    /** Controls at the foot of the open details, such as Edit. */
    actions?: Snippet | undefined
  }

  /**
   * The one line under a roadmap's title (STY-065 S2, S3): a list named "Roadmap
   * details" of its facts, ending in "Product details", a disclosure closed until
   * pressed, since what it holds is about the product the roadmap is for (STY-024): a
   * heading holding a text button with a chevron, a Changed tag beside it while closed
   * and a change is pending. The line wraps between its items. Open, it shows under the
   * line each of the vision, service description, family, with its colour (STY-028 S1),
   * and category, under its label, only when it has one; text keeps its line breaks. A
   * roadmap with none says so, so editing has a place to start. `actions` end what it
   * shows.
   */
  const { roadmap, changed = false, actions }: ProductDetailsProps = $props()

  const translation = useTranslation()
  const headingId = $props.id()
  let open = $state(false)

  const content = useContent()
  const fields = $derived(
    (
      [
        { key: "vision", value: roadmap.vision },
        { key: "serviceDescription", value: roadmap.serviceDescription },
        { key: "family", value: roadmap.family },
        { key: "category", value: roadmap.category },
      ] as const
    )
      .filter(
        (field): field is { key: ProductDetailsField; value: LocalisedText } =>
          field.value !== null,
      )
      .map(({ key, value }) => ({ key, value: content(value) }))
      .filter(({ value }) => value.text !== ""),
  )
</script>

<Collapsible
  {open}
  onOpenChange={(next: boolean) => {
    open = next
  }}
>
  {#snippet child({ props })}
    <section {...props} aria-labelledby={headingId} class="flex flex-col">
      <ul
        aria-label={translation.t("roadmaps.facts.name")}
        class="flex flex-wrap items-center gap-x-5 text-body-xs"
      >
        <RoadmapFacts {roadmap} />
        <li class="flex items-center gap-x-2">
          <h2 id={headingId} class="text-body-xs">
            <CollapsibleTrigger>
              {#snippet child({ props: triggerProps })}
                <button
                  {...triggerProps}
                  type="button"
                  class="relative flex min-h-8 items-center gap-1 text-left text-link outline-none after:absolute after:inset-x-0 after:-inset-y-1.5 hover:text-link-hover focus-visible:focus-link"
                >
                  <span class="underline underline-offset-4">
                    {translation.t("roadmaps.productDetails.title")}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    class={cn(
                      "size-4 shrink-0 transition-transform",
                      open && "rotate-180",
                    )}
                  />
                </button>
              {/snippet}
            </CollapsibleTrigger>
          </h2>
          {#if !open && changed}
            <ChangedTag />
          {/if}
        </li>
      </ul>
      <CollapsibleContent
        class="mt-2 mb-1 flex max-w-prose flex-col gap-4 border-l-4 border-border py-1 pl-4"
      >
        {#if fields.length === 0}
          <p class="text-muted-foreground">
            {translation.t("roadmaps.productDetails.empty")}
          </p>
        {:else}
          <dl class="flex flex-col gap-3">
            {#each fields as { key, value } (key)}
              <div class="flex flex-col gap-0.5">
                <dt class="font-bold">
                  {translation.t(`roadmaps.productDetails.fields.${key}`)}
                </dt>
                <dd class="flex items-stretch gap-2.5">
                  {#if key === "family"}
                    <RoadmapSwatch colour={roadmap.colour} />
                  {/if}
                  <span
                    lang={value.lang}
                    class="min-w-0 wrap-break-word whitespace-pre-line"
                  >
                    {value.text}
                  </span>
                </dd>
              </div>
            {/each}
          </dl>
        {/if}
        {@render actions?.()}
      </CollapsibleContent>
    </section>
  {/snippet}
</Collapsible>
