# Forms

Lay out every editor form field with `FormField`
(`apps/editor/src/features/roadmaps/components/form-field.tsx`): label, hint,
then the error (`FieldError`, with its screen-reader prefix), then the control,
which it ties to the hint and error through `aria-describedby` and marks with
`aria-invalid`. shadcn's `Field` parts are not installed; add them only with an
owner decision to replace `FormField`.

Installed controls: `Input`, `Textarea`, `Label`, `Checkbox`, `NativeSelect`.
Add the rest (`Select`, `Combobox`, `Switch`, `RadioGroup`, `ToggleGroup`,
`InputGroup`) before using them.

- Choose the control by the choice: `Input`, `Textarea`, `NativeSelect` (or
  `Select` when a custom popup is needed), `Combobox` for search, `Switch` or
  `Checkbox` for a boolean, `RadioGroup` for one of a few, `ToggleGroup` for 2
  to 5 options shown as buttons (never looped `Button`s with manual active
  state).
- Put `InputGroupInput` or `InputGroupTextarea` inside an `InputGroup`, never a
  raw `Input`; put a button beside an input in `InputGroupAddon`, not
  absolutely positioned.
- Group related checkboxes or radios in a `fieldset` with a `legend`, not a
  `div` with a heading.
- Take every label, hint and error through `t()` (ADR-008).

```tsx
<FormField id="title" label={t("item.title")} error={titleError}>
  {(control) => <Input {...control} />}
</FormField>
```
