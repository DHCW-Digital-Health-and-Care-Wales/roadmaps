# Icons

- Import icons from `lucide-react` (`iconLibrary` in `apps/editor/components.json`), by their `Icon`-suffixed names (`SearchIcon`).
- Mark an icon in a `Button` with `data-icon="inline-start"` or `data-icon="inline-end"`; no margin class.
- Leave icon sizing to the component: no `size-4` or `w-4 h-4` on an icon inside `Button`, `DropdownMenuItem`, `Alert` or another `components/ui` part.
- Pass an icon as an element, `icon={<CheckIcon />}` (type `ReactNode`), as `StatusPanel` and the navigation links do, not as a string key into a lookup map.
- Give an icon-only control an `aria-label` through `t()`.

```tsx
<Button>
  <SearchIcon data-icon="inline-start" />
  {t("search.submit")}
</Button>
```
