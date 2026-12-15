<script lang="ts">
  import {
    Alert,
    AlertAction,
    AlertContent,
    AlertDescription,
    AlertTitle,
  } from "./index"

  const { mode }: { mode: "default" | "note" | "heading-with-action" } =
    $props()
</script>

{#if mode === "default"}
  <Alert>
    <AlertContent>
      <AlertTitle>Title</AlertTitle>
      <AlertDescription>Description</AlertDescription>
    </AlertContent>
  </Alert>
{:else if mode === "note"}
  <Alert role="note">Where the data comes from</Alert>
{:else}
  <Alert>
    <AlertContent>
      <AlertTitle as="h2">Couldn't load</AlertTitle>
    </AlertContent>
    <AlertAction>
      <button type="button">Retry</button>
    </AlertAction>
  </Alert>
{/if}
