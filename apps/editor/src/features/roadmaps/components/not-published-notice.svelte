<script lang="ts">
  import { EyeOff } from "@lucide/svelte"
  import type { Snippet } from "svelte"

  import { useTranslation } from "@/i18n"

  interface NotPublishedNoticeProps {
    /** "Publish roadmap", at the notice's end, for a member who may publish it. */
    action?: Snippet | undefined
  }

  /**
   * Says a roadmap is not on the public site, on its page, with the action that puts it
   * there for a member who may (STY-139 S2): one strip under the facts, the only thing in
   * the header that asks for attention, gone once the roadmap is published.
   */
  const { action }: NotPublishedNoticeProps = $props()

  const translation = useTranslation()
</script>

<div
  class="flex flex-wrap items-center gap-x-4 gap-y-3 border-l-4 border-input bg-muted py-3 pr-3 pl-4"
>
  <p class="flex min-w-48 flex-1 items-start gap-2.5 text-body-xs">
    <EyeOff aria-hidden="true" class="mt-0.5 size-4 shrink-0" />
    <span>
      <strong>{translation.t("roadmaps.notPublished")}</strong>
      <br />
      {translation.t("roadmaps.notPublishedNote")}
    </span>
  </p>
  {@render action?.()}
</div>
