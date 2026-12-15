<script lang="ts">
  import { textLinkClasses } from "@/components/layout/text-link-classes"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  interface CutControlProps {
    /** The id of what the control shows more of. */
    controls: string
    open: boolean
    onToggle: () => void
    /** Follows its words, for assistive technology: "of the description of First item". */
    subject: string
  }

  /**
   * "Show more", drawn as a text link, "Show less" once the field is open: one button,
   * which keeps focus as its words change and says whether the field is open.
   */
  const { controls, open, onToggle, subject }: CutControlProps = $props()

  const translation = useTranslation()
</script>

<button
  type="button"
  aria-expanded={open}
  aria-controls={controls}
  onclick={onToggle}
  class={cn(textLinkClasses, "mt-1 inline-flex min-h-6 items-center text-left")}
>
  {translation.t(open ? "roadmaps.items.cut.less" : "roadmaps.items.cut.more")}
  <span class="sr-only">{subject}</span>
</button>
