<script lang="ts">
  import { untrack } from "svelte"

  import OpeningField from "./opening-field.svelte"

  const {
    initial = [],
    hint,
    onSubmit,
  }: {
    initial?: readonly string[] | undefined
    hint?: string | undefined
    onSubmit: () => void
  } = $props()

  let names = $state<readonly string[]>(untrack(() => initial))
  let typed = $state("")

  const add = () => {
    if (typed === "") return
    names = [...names, typed]
    typed = ""
  }
</script>

<form
  aria-label="Example"
  onsubmit={(event) => {
    event.preventDefault()
    onSubmit()
  }}
>
  <OpeningField
    label="Names"
    subject="names"
    summary={names.length > 0 ? names.join(", ") : null}
    none="No names"
    {hint}
    onShut={add}
  >
    {#snippet children(focusOnOpen)}
      {#each names as name (name)}
        <button
          type="button"
          onclick={() => {
            names = names.filter((each) => each !== name)
          }}
        >
          {`Remove ${name}`}
        </button>
      {/each}
      <input
        {@attach focusOnOpen}
        aria-label="Add a name"
        value={typed}
        oninput={(event) => {
          typed = event.currentTarget.value
        }}
      />
      <button type="button" onclick={add}>Add name</button>
    {/snippet}
  </OpeningField>
</form>
