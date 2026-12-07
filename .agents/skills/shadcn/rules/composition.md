# Composition

- Put items inside their group: `SelectItem` in `SelectGroup`, `DropdownMenuItem` and `DropdownMenuSub` in `DropdownMenuGroup`, `CommandItem` in `CommandGroup`.
- Give every `Dialog`, `AlertDialog` and `Sheet` a `Title` (`DialogTitle`, `AlertDialogTitle`, `SheetTitle`), with `className="sr-only"` when it is hidden, and a `Description`.
- Pick the overlay by task: `Dialog` for a focused task with input, `AlertDialog` for confirming a destructive action, `Sheet` for a side panel, `Popover` for small contextual content, `Tooltip` for a label on hover or focus.
- Use `Alert` (`AlertTitle`, `AlertDescription`) for callouts and outcomes, not a styled `div`; the editor has no toasts (ADR-005).
- Use `Empty` (`EmptyHeader`, `EmptyMedia`, `EmptyTitle`, `EmptyDescription`, `EmptyContent`) for an empty state.
- Use `Skeleton` for a loading placeholder, not an `animate-pulse` div; use `Badge` for a status chip, not a styled `span`.
- Compose `Button` loading as `Spinner` with `data-icon` plus `disabled`; `Button` has no `isPending` or `isLoading`.
- Compose `Card` in full (`CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`), not everything in `CardContent`.
- Keep `TabsTrigger` inside `TabsList`, and give an `Avatar` an `AvatarFallback`.
- Use `Separator` instead of `<hr>` or a `border-t` div.

Not installed yet: `Card`, `Tabs`, `Avatar`, `Separator`, `Spinner`, `Command`; the rules for them apply once `add` brings them in.
