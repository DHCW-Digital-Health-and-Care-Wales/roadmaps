<script lang="ts">
  import { Checkbox } from "@/components/ui/checkbox"
  import { useTranslation } from "@/i18n"

  interface MarkUpdatedCheckboxProps {
    checked: boolean
    disabled: boolean
    onCheckedChange: (checked: boolean) => void
  }

  /**
   * "Mark as updated today", in a dialog that publishes or saves: ticked, the roadmap's
   * `Last updated` is set to today in the same write (STY-036 S6). Unticked by default.
   */
  const { checked, disabled, onCheckedChange }: MarkUpdatedCheckboxProps =
    $props()

  const translation = useTranslation()
</script>

<label class="flex min-h-10 cursor-pointer items-center gap-3">
  <Checkbox
    {checked}
    {disabled}
    onCheckedChange={(next: boolean) => {
      onCheckedChange(next)
    }}
  />
  <span class="min-w-0 wrap-break-word">
    {translation.t("roadmaps.publish.markUpdated")}
  </span>
</label>
