# Styling

- Use semantic tokens (`bg-primary`, `text-muted-foreground`, `text-destructive`), never raw colours such as `bg-blue-500` or `text-emerald-600`; use a `Badge` variant for a status.
- Add a colour the tokens lack as a token in `apps/editor/src/styles/globals.css` (ADR-010), never as a raw class.
- Use a variant (`variant="secondary"`, `size="sm"`) before overriding classes on a component.
- Keep `className` on a component to layout; do not set its colour, font weight or size.
- Use `flex` with `gap-*` (`flex flex-col gap-4`), not `space-x-*` or `space-y-*`.
- Use `size-10`, not `w-10 h-10`, when both are equal.
- Use `truncate`, not `overflow-hidden text-ellipsis whitespace-nowrap`.
- Use semantic tokens for dark mode rather than `dark:` colour overrides (`bg-background`, not `bg-white dark:bg-gray-950`).
- Merge or condition classes with `cn()` from `@/lib/utils`, not template-literal ternaries.
- Leave stacking to overlays (`Dialog`, `Sheet`, `AlertDialog`, `DropdownMenu`, `Tooltip`, `Popover`); add no `z-*` class to them.
- Apply focus styles with the state-variant utilities `apps/editor/AGENTS.md` (_Conventions_) names.

```tsx
<div className={cn("flex items-center", isActive ? "bg-primary text-primary-foreground" : "bg-muted")}>
```
