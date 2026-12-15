<script lang="ts">
  import {
    NativeSelect,
    NativeSelectOption,
  } from "@/components/ui/native-select"

  import FormField from "../components/form-field.svelte"
  import RoadmapSwatch from "../components/roadmap-swatch.svelte"
  import type { ChoiceOption } from "./edit-form-types"

  interface ChoiceFieldProps {
    id: string
    label: string
    /** The choices, in this order. */
    options: readonly ChoiceOption[]
    value: string
    /** Held at its value, as while its options are read or a write is under way. */
    disabled?: boolean | undefined
    error?: string | undefined
    ref?: HTMLSelectElement | null | undefined
    onChange: (value: string) => void
  }

  /**
   * A field chosen from a list (STY-028): a select, with the chosen option's colour beside
   * it when the options have colours.
   */
  let {
    id,
    label,
    options,
    value,
    disabled,
    error,
    ref = $bindable(null),
    onChange,
  }: ChoiceFieldProps = $props()

  const chosen = $derived(options.find((option) => option.value === value))
  const coloured = $derived(options.some(({ colour }) => colour !== undefined))
</script>

<FormField {id} {label} {error}>
  {#snippet children(control)}
    <div class="flex items-stretch gap-2.5">
      {#if coloured}
        <RoadmapSwatch colour={chosen?.colour ?? null} />
      {/if}
      <NativeSelect
        bind:ref
        {value}
        {disabled}
        {...control}
        onchange={(event: Event & { currentTarget: HTMLSelectElement }) => {
          onChange(event.currentTarget.value)
        }}
      >
        {#each options as option (option.value)}
          <NativeSelectOption
            value={option.value}
            lang={option.lang}
            disabled={option.disabled}
            text={option.label}
          />
        {/each}
      </NativeSelect>
    </div>
  {/snippet}
</FormField>
