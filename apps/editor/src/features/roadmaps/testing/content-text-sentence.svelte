<script lang="ts">
  import type { LocalisedText } from "@/domain/roadmap/localised-text"
  import { Trans } from "@/i18n"

  import ContentText from "../components/content-text.svelte"

  interface Props {
    title: LocalisedText
  }

  const { title: titleValue }: Props = $props()
</script>

<p>
  <Trans i18nKey="roadmaps.edit.removal.title">
    {#snippet title()}<ContentText value={titleValue} />{/snippet}
  </Trans>
</p>
