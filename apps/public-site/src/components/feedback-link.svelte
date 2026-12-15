<script lang="ts">
  import { useStrings } from "../i18n"
  import { FEEDBACK_URL } from "../lib/links"

  /** "Give feedback" in body text, opening the feedback issue form. */
  const strings = useStrings()
</script>

<a
  href={FEEDBACK_URL}
  target="_blank"
  rel="external noreferrer"
  class="font-medium text-action underline underline-offset-4 hover:no-underline"
>
  {strings.site.giveFeedback}
</a>
