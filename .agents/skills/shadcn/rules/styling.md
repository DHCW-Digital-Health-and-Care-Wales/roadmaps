# Styling

- Colour only through the semantic tokens `apps/editor/AGENTS.md` (_Conventions_) sets,
  and a status through a `Badge` variant.
- Use a variant (`variant="secondary"`, `size="sm"`) before overriding classes on a
  component.
- Keep `class` on a component to layout; do not set its colour, font weight or size.
- Use `flex` with `gap-*` (`flex flex-col gap-4`), not `space-x-*` or `space-y-*`.
- Leave dark mode to the tokens: no `dark:` colour overrides.
- Merge or condition classes with `cn()` from `@/lib/utils`, not template-literal
  ternaries.
- Leave stacking to overlays (`Dialog`, `Sheet`, `AlertDialog`, `DropdownMenu`,
  `Tooltip`, `Popover`); add no `z-*` class to them.
- Apply focus styles with the state-variant utilities `apps/editor/AGENTS.md`
  (_Conventions_) names.
