# `bits-ui` (Svelte 5)

Primitives wrap `bits-ui` (ADR-022): there is no `asChild`, no Base UI `render` prop, no
`@radix-ui/*` and no `@base-ui/*`. Where a local primitive in
`apps/editor/src/components/ui/` adds DHCW behaviour or CSP guards, that local primitive
is the contract.

## `child` snippets and triggers

- Compose triggers and close controls with `bits-ui`'s `{#snippet child({ props })}`
  pattern (`DropdownMenuTrigger`, `TooltipTrigger`, `CollapsibleTrigger`, `SheetTrigger`,
  `SheetClose`, `DialogClose`), spreading `{...props}` onto `<Button>` or a native
  element; never wrap a `<Button>` inside another `<button>`.
- The editor's dialogs have no trigger part: `FormDialog` opens a controlled `Dialog`
  from its `opener` (`finalFocus`), so focus returns to the opener when the dialog closes.

```svelte
<DropdownMenuTrigger>
  {#snippet child({ props })}
    <Button {...props} variant="secondary">
      {translation.t("open")}
    </Button>
  {/snippet}
</DropdownMenuTrigger>
```

- Style a link (`<a>`) as a button with `cn(buttonVariants({ variant: "secondary" }))` on
  the `<a>` directly — never nest `<Button>` inside `<a>` or add `role="button"` to a
  link. Keep `cn`, or the base variant's `border-transparent` beats the secondary border.

## Controlled and uncontrolled state

- Support both controlled and uncontrolled usage on wrappers via Svelte 5 function
  bindings (`bind:open={get, set}`, `bind:checked={get, set}`) as
  `apps/editor/src/components/ui/dialog/dialog.svelte`,
  `apps/editor/src/components/ui/dropdown-menu/dropdown-menu.svelte` and
  `apps/editor/src/components/ui/checkbox/checkbox.svelte` do, so callers may pass either
  `open` + `onOpenChange` or `bind:open`.

## Strict CSP and modal accessibility

- Never spread `bits-ui`'s `props.style` onto a DOM element: `setAttribute("style", …)`
  violates strict CSP `style-src 'self'` (ADR-020, ADR-022). Pair
  `{...stripStyleProp(props)}` with `{@attach cssomStyle(props.style)}` from
  `apps/editor/src/components/ui/csp-style.ts` on every floating, animated or positioned
  primitive (`Dialog`, `AlertDialog`, `Sheet`, `DropdownMenu`, `Tooltip`, `Collapsible`).
- Omit `name` on `Checkbox` (`apps/editor/src/components/ui/checkbox/checkbox.svelte`)
  and any future `bits-ui` form primitive that emits an inline-styled `<HiddenInput>`
  when `name` is set.
- Attach `hideModalBackground` (`apps/editor/src/components/ui/modal-background.ts`) and
  `restoreCloseFocusOnUnmount` (`apps/editor/src/components/ui/focus-target.ts`) on modal
  overlays so `<header>` and `<main>` take `aria-hidden="true"` while active `[aria-live]`
  regions stay exposed and focus returns cleanly on unmount.

## Adding a new `bits-ui` primitive

Not yet installed: `Select`, `ToggleGroup`, `Slider`, `Accordion`, `Combobox`, `Popover`.
When a task needs one:

- Create `apps/editor/src/components/ui/<name>/` with focused `.svelte` parts and an
  `index.ts` barrel exporting only used symbols (`knip`).
- Import `cn` from `@/lib/utils` (never the bare `cn` package), style solely with
  `apps/editor/src/styles/globals.css` semantic tokens, and route every `props.style`
  through `csp-style.ts`.
- Match `bits-ui` v2's discriminated `type="single" | "multiple"` API on `Select`,
  `ToggleGroup`, `Accordion` and `Combobox` (and numeric vs array `value` on `Slider`).
