# Composition

- Put `DropdownMenuLabel` inside `DropdownMenuGroup` so menu sections stay properly
  labelled and grouped (and likewise group headings inside `SelectGroup` / `CommandGroup`
  when those primitives are added).
- Give every `Dialog`, `AlertDialog` and `Sheet` a `Title` (`DialogTitle`,
  `AlertDialogTitle`, `SheetTitle`), with `class="sr-only"` when it is hidden; add a
  description only where the part exists and the copy says something the title does not.
- Pick the overlay by task: `FormDialog`
  (`apps/editor/src/features/roadmaps/dialogs/form-dialog.svelte`, a controlled `Dialog`
  opened from its `opener`) for a task with input, `DialogContent position="right"` for a
  side panel, `AlertDialog` for confirming a destructive action, `Tooltip` for a label on
  hover or focus, and `Popover` for small contextual content. `Sheet` is only the
  navigation drawer.
- Use `Alert` (`AlertContent`, `AlertTitle`, `AlertDescription`, `AlertAction`) for
  callouts, not a styled `div`, and show an outcome as an `Alert` at the top of the page
  in view, as `apps/editor/src/features/auth/components/auth-notice.svelte` does; the
  editor has no toasts (ADR-022).
- Use `Empty` (`EmptyHeader`, `EmptyMedia`, `EmptyTitle`, `EmptyDescription`,
  `EmptyContent`) for an empty state.
- Use `Skeleton` for a loading placeholder, not an `animate-pulse` div; use `Badge` for a
  status chip, not a styled `span`.
- Compose `Button` loading with a spinner icon (`data-icon`) plus `disabled`; `Button`
  has no `isPending` or `isLoading`.

Not installed yet: `Spinner`, `Command`, `Popover`, `Select`, `Combobox`; add them under
`apps/editor/src/components/ui/` following `rules/bits-ui.md` when a task needs them.
