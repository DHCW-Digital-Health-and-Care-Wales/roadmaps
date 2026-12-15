<script lang="ts">
  import { EyeOff } from "@lucide/svelte"

  import { Badge } from "@/components/ui/badge"
  import { useTranslation } from "@/i18n"

  interface NotPublishedBadgeProps {
    /** For a card that names it in its link's description. */
    id?: string | undefined
  }

  /** Says a roadmap is not on the public site, on its card and its page. */
  const { id }: NotPublishedBadgeProps = $props()

  const translation = useTranslation()
</script>

<Badge {id} variant="outline">
  <EyeOff data-icon="inline-start" aria-hidden="true" />
  {translation.t("roadmaps.notPublished")}
</Badge>
