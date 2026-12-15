# Icons

- Import icons from `@lucide/svelte` by their canonical component names (`Search`, `X`,
  `Check`, `TriangleAlert`).
- Mark decorative icons with `aria-hidden="true"`, and mark an icon inside a `Button`
  with `data-icon="inline-start"` or `data-icon="inline-end"` instead of a margin class.
- Leave icon sizing to the component: no `size-4` or `w-4 h-4` on an icon inside
  `Button`, `DropdownMenuItem`, `Alert` or another `apps/editor/src/components/ui/` part.
- Pass an icon to a composable component as a Svelte 5 `Snippet` prop, as `StatusPanel`
  (`apps/editor/src/features/roadmaps/components/status-panel.svelte`) does, not as a
  string key into a lookup map.
- Give an icon-only control an `aria-label` (or an `sr-only` label).

```svelte
<Button>
  <Search data-icon="inline-start" aria-hidden="true" />
  {translation.t("search.submit")}
</Button>
```
