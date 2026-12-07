# Composition

- Put a `DropdownMenuLabel` inside a `DropdownMenuGroup` (Base UI throws otherwise), and likewise `SelectLabel` in `SelectGroup`; keep `SelectItem` in `SelectGroup` and `CommandItem` in `CommandGroup`.
- Give every `Dialog`, `AlertDialog` and `Sheet` a `Title` (`DialogTitle`, `AlertDialogTitle`, `SheetTitle`), with `className="sr-only"` when it is hidden; add a description only where the part exists and the copy says something the title does not.
- Pick the overlay by task: `FormDialog` (`apps/editor/src/features/roadmaps/dialogs/form-dialog.tsx`, a controlled `Dialog` opened from its `opener`) for a task with input, `DialogContent position="right"` for a side panel, `AlertDialog` for confirming a destructive action, `Tooltip` for a label on hover or focus, and `Popover` for small contextual content. `Sheet` is only the navigation drawer.
- Use `Alert` (`AlertTitle`, `AlertDescription`) for callouts and outcomes, not a styled `div`; the editor has no toasts (ADR-005).
- Use `Empty` (`EmptyHeader`, `EmptyMedia`, `EmptyTitle`, `EmptyDescription`, `EmptyContent`) for an empty state.
- Use `Skeleton` for a loading placeholder, not an `animate-pulse` div; use `Badge` for a status chip, not a styled `span`.
- Compose `Button` loading as `Spinner` with `data-icon` plus `disabled`; `Button` has no `isPending` or `isLoading`.
- Compose `Card` in full (`CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`), not everything in `CardContent`.
- Keep `TabsTrigger` inside `TabsList`, and give an `Avatar` an `AvatarFallback`.
- Use `Separator` instead of `<hr>` or a `border-t` div.

Not installed yet: `Card`, `Tabs`, `Avatar`, `Separator`, `Spinner`, `Command`, `Popover`, `Select`, `Combobox`; the rules for them apply once `add` brings them in.
