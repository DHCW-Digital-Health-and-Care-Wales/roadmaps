# Base UI

Primitives are Base UI (ADR-005): there is no `asChild` and no `@radix-ui/*`. Where a generated file differs from the registry, the generated file is what runs.

## `render`

- Replace a part's element with `render`; wrap a trigger in no extra element.
- Apply it to every trigger, close and link part (`DropdownMenuTrigger`, `TooltipTrigger`, `CollapsibleTrigger`, `SheetTrigger`, `SheetClose`, `DialogClose`).
- `Button` and `Badge` take `render` too.
- The editor's dialogs have no trigger part: `SidePanel` is a controlled `Dialog` given its `finalFocus`, the control that opened it, so focus returns to it.

```tsx
<DropdownMenuTrigger render={<Button variant="secondary" />}>
  {t("open")}
</DropdownMenuTrigger>
```

- Add `nativeButton={false}` when `render` turns a button-based part into a non-button (`<a>`, `<span>`).
- Style a router `<Link>` as a button with `cn(buttonVariants({ variant: "secondary" }))`, not `<Button render={<Link />} />`, which adds `role="button"` to the link. Keep `cn`, or the variant's `border-transparent` beats the secondary border.

## Parts to add before use

These are not installed; their Base UI shape applies once `add` brings them in.

- `Select`: give the root an `items` array (`{ label, value }`); show a placeholder as an item with `value: null`; position the content with `alignItemWithTrigger={false}`, not Radix's `position`. A multiple or object-valued select uses `multiple` or `itemToStringValue`, with a render function in `SelectValue`.
- `ToggleGroup`: pass `multiple` for several selections and no `type`; `defaultValue` and `value` are arrays (`value={[value]}`).
- `Slider`: a single thumb takes a number (`defaultValue={50}`); a range takes an array.
- `Accordion`: pass `multiple` for several open items and no `type` or `collapsible`; `defaultValue` is an array.
