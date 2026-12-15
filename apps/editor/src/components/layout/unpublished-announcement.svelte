<script lang="ts">
  import { untrack } from "svelte"

  import { useTranslation } from "@/i18n"

  export interface UnpublishedAnnouncementProps {
    /** How many roadmaps have unpublished changes. */
    count: number
  }

  /**
   * Says to a screen reader how many roadmaps have unpublished changes, when that number
   * changes (STY-055 S4): a roadmap gaining its first change or losing its last, not an edit
   * of one with changes, nor a change of language. Always in the page, at any width, as the
   * navigation that draws the count is not while it is a closed drawer; empty until there
   * has been a count, then saying none is left once the last has gone. A live region, not a
   * `status`, which the page's own notices are found by.
   */
  const { count }: UnpublishedAnnouncementProps = $props()
  const { t } = useTranslation()

  // What was last said, in the language of the time: text that follows the language
  // would be read again as it changes.
  let said = $state<{ count: number; text: string } | null>(null)

  $effect.pre(() => {
    const currentCount = count
    const last = untrack(() => said)
    if ((currentCount > 0 || last !== null) && last?.count !== currentCount) {
      said = {
        count: currentCount,
        text: untrack(() =>
          t("layout.navigation.unpublished", { count: currentCount }),
        ),
      }
    }
  })
</script>

<div aria-live="polite" aria-atomic="true" class="sr-only">
  {said?.text ?? ""}
</div>
