<script lang="ts">
  import { BuildingComplex, Tag } from "@lucide/svelte"
  import type { Snippet } from "svelte"

  /**
   * The fields whose name carries an icon, by the names a field goes by: an item's tags,
   * and its organisations on a card (`organisations`) or in a form and a review
   * (`organisationIds`). Every other field's name stays plain (STY-079 D3).
   */
  const ICONS = {
    tags: Tag,
    organisations: BuildingComplex,
    organisationIds: BuildingComplex,
  } as const

  function isIconField(field: string): field is keyof typeof ICONS {
    return Object.hasOwn(ICONS, field)
  }

  interface FieldNameProps {
    /** The field the name is of, which chooses its icon: none for most fields. */
    field?: string | undefined
    /** The name as text, when not given as children. */
    text?: string | undefined
    /** The name, as the catalogue words it. */
    children?: Snippet | undefined
  }

  /**
   * A field's name, with the field's icon before it when it has one (STY-079): hidden
   * from assistive technology, so the name reads as it did, the name's colour and as
   * tall as its text, centred on the line, the icon and the name wrapping together.
   */
  const { field, text, children }: FieldNameProps = $props()

  const Icon = $derived(
    field !== undefined && isIconField(field) ? ICONS[field] : null,
  )
</script>

{#if Icon}
  <span class="inline-flex items-center gap-1.5">
    <Icon aria-hidden="true" class="size-[1em] shrink-0" /><span>
      {#if children}{@render children()}{:else}{text}{/if}
    </span>
  </span>
{:else if children}
  {@render children()}
{:else}
  {text}
{/if}
