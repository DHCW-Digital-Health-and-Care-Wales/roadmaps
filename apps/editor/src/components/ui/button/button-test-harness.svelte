<script lang="ts">
  import { Button } from "./index"

  const {
    mode = "soft-disabled",
    onClick,
    onSubmit,
    onRef,
  }: {
    mode?: "soft-disabled" | "form-submit" | "native-disabled" | "ref-default"
    onClick?: () => void
    onSubmit?: () => void
    onRef?: (el: HTMLButtonElement | null) => void
  } = $props()

  let buttonRef = $state<HTMLButtonElement | null>(null)

  $effect(() => {
    onRef?.(buttonRef)
  })
</script>

{#if mode === "soft-disabled"}
  <Button
    variant="secondary"
    disabled
    focusableWhenDisabled
    onclick={() => {
      onClick?.()
    }}
  >
    Refresh
  </Button>
{:else if mode === "form-submit"}
  <form
    onsubmit={(event) => {
      event.preventDefault()
      onSubmit?.()
    }}
  >
    <Button
      type="submit"
      disabled
      focusableWhenDisabled
      onclick={() => {
        onClick?.()
      }}
    >
      Publish
    </Button>
  </form>
{:else if mode === "native-disabled"}
  <Button
    disabled
    onclick={() => {
      onClick?.()
    }}
  >
    Save
  </Button>
{:else}
  <Button bind:ref={buttonRef}>Action</Button>
{/if}
