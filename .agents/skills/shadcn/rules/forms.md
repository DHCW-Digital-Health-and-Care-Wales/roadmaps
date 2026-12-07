# Forms

Installed controls: `Input`, `Textarea`, `Label`, `Checkbox`, `NativeSelect`. Add the rest (`Field`, `InputGroup`, `Select`, `Switch`, `RadioGroup`, `ToggleGroup`) before using them.

- Lay a form out as `FieldGroup` of `Field`s (`FieldLabel`, control, `FieldDescription`), not a `div` with `space-y-*` or `grid gap-*`.
- Use `Field orientation="horizontal"` for a label beside its control, and `FieldLabel className="sr-only"` for a visually hidden label; keep `htmlFor` and `id` paired.
- Group related checkboxes or radios in `FieldSet` with a `FieldLegend`, not a `div` with a heading.
- Choose the control by the choice: `Input`, `Textarea`, `Select` (or `NativeSelect` when no custom popup is needed), `Combobox` for search, `Switch` or `Checkbox` for a boolean, `RadioGroup` for one of a few, `ToggleGroup` for 2 to 5 options shown as buttons (never looped `Button`s with manual active state).
- Put `InputGroupInput` or `InputGroupTextarea` inside an `InputGroup`, never a raw `Input`; put a button beside an input in `InputGroupAddon`, not absolutely positioned.
- Mark an invalid field with `data-invalid` on `Field` and `aria-invalid` on the control; mark a disabled one with `data-disabled` on `Field` and `disabled` on the control. Both are needed: the field styles its label and description, the control its border.
- Take every label, description and error through `t()` (ADR-008).

```tsx
<Field data-invalid>
  <FieldLabel htmlFor="title">{t("item.title")}</FieldLabel>
  <Input id="title" aria-invalid />
  <FieldDescription>{t("item.title.required")}</FieldDescription>
</Field>
```
