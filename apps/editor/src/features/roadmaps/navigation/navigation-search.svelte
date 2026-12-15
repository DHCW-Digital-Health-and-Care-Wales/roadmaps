<script lang="ts" module>
  import type { NavigationForm } from "./navigation-entry-shared"

  export interface NavigationSearchBoxProps {
    form: NavigationForm
    /** Opens the navigation from its rail, remembered as open (S9). */
    onOpenNavigation: () => void
  }
</script>

<script lang="ts">
  import { Search, X } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import { Input } from "@/components/ui/input"
  import { useTranslation } from "@/i18n"

  import { useNavigationSearch } from "./navigation-search-context.svelte.ts"

  /**
   * The navigation's search, at the start of its top row (STY-061): a box that narrows the
   * roadmaps as the Product Lead types, and folded to a rail a spyglass that opens the
   * navigation with focus in it (S9, D4). Nothing until the roadmaps are read (S11, D6).
   */
  const { form, onOpenNavigation }: NavigationSearchBoxProps = $props()

  const translation = useTranslation()
  const search = useNavigationSearch()
  let inputEl = $state<HTMLInputElement | null>(null)

  $effect(() => {
    if (form !== "rail" && inputEl && search.takeFocusRequest("search")) {
      inputEl.focus()
    }
  })

  function clear() {
    search.clear()
    inputEl?.focus()
  }
</script>

{#if search.groups !== null}
  {#if form === "rail"}
    <Button
      variant="header"
      size="icon"
      class="w-full"
      onclick={() => {
        search.requestFocus("search")
        onOpenNavigation()
      }}
    >
      <Search aria-hidden="true" /><span class="sr-only">
        {translation.t("roadmaps.navigation.search.label")}
      </span>
    </Button>
  {:else}
    <div class="relative min-w-0 flex-1">
      <Search
        aria-hidden="true"
        class="pointer-events-none absolute top-2.5 left-2.5 size-5 text-muted-foreground"
      />
      <Input
        bind:ref={inputEl}
        type="search"
        autocomplete="off"
        spellcheck={false}
        aria-label={translation.t("roadmaps.navigation.search.label")}
        placeholder={translation.t("roadmaps.navigation.search.placeholder")}
        value={search.query}
        oninput={(event: Event & { currentTarget: HTMLInputElement }) => {
          search.type(event.currentTarget.value)
        }}
        onkeydown={(event: KeyboardEvent) => {
          // With text, Escape empties the search; in an empty one it goes on, closing the
          // drawer (S10).
          if (event.key !== "Escape" || search.query === "") return
          event.preventDefault()
          event.stopPropagation()
          clear()
        }}
        class="h-10 px-9 py-0 [&::-webkit-search-cancel-button]:appearance-none"
      />
      {#if search.query !== ""}
        <Button
          variant="ghost"
          size="icon-sm"
          class="absolute top-1 right-1"
          onclick={clear}
        >
          <X aria-hidden="true" />
          <span class="sr-only">
            {translation.t("roadmaps.navigation.search.clear")}
          </span>
        </Button>
      {/if}
    </div>
  {/if}
{/if}
