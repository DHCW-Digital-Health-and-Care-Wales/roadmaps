# Forms

Lay out every editor form field with `FormField`
(`apps/editor/src/features/roadmaps/components/form-field.svelte`): label, hint, then the
error (`FieldError`, with its screen-reader prefix, or below when `errorBelow` is set),
then the control, which it ties to the hint and error through `aria-describedby` and marks
with `aria-invalid`.

Installed controls: `Input`, `Textarea`, `Label`, `Checkbox`, `NativeSelect`. Add any
other control (`Select`, `Combobox`, `Switch`, `RadioGroup`, `ToggleGroup`, `InputGroup`)
under `apps/editor/src/components/ui/` before using it.

- Choose the control by the choice: `Input`, `Textarea`, `NativeSelect` (or `Select` when
  a custom popup is needed), `Combobox` for search, `Switch` or `Checkbox` for a boolean,
  `RadioGroup` for one of a few, `ToggleGroup` for 2 to 5 options shown as buttons (never
  looped `Button`s with manual active state).
- Group related checkboxes or radios in a `fieldset` with a `legend`, not a `div` with a
  heading.

```svelte
<FormField id="title" label={translation.t("item.title")} error={titleError}>
  {#snippet children(control)}
    <Input {...control} bind:value={title} />
  {/snippet}
</FormField>
```
