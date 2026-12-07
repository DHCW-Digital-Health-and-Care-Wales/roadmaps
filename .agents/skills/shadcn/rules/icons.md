# Icons

- Import icons from `lucide-react` (`iconLibrary` in `apps/editor/components.json`), as `SearchIcon` names.
- Mark an icon in a `Button` with `data-icon="inline-start"` or `data-icon="inline-end"`; no margin class.
- Leave icon sizing to the component: no `size-4` or `w-4 h-4` on an icon inside `Button`, `DropdownMenuItem`, `Alert` or another `components/ui` part.
- Pass an icon as a component, `icon={CheckIcon}` (type `React.ComponentType`), not as a string key into a lookup map.
- Give an icon-only control an `aria-label` through `t()`.

```tsx
<Button>
  <SearchIcon data-icon="inline-start" />
  {t("search.submit")}
</Button>
```
