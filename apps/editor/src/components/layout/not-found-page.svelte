<script lang="ts">
  import { resolve } from "$app/paths"

  import { useTranslation } from "@/i18n"

  import { textLinkClasses } from "./text-link-classes"

  /** Rendered by the root route for any unknown path: what happened, and a link home. */
  const { t } = useTranslation()
</script>

<section>
  <h1 class="text-heading-xl">{t("notFound.title")}</h1>
  <p class="mt-4 max-w-2xl text-pretty">{t("notFound.description")}</p>
  <p class="mt-4">
    <a href={resolve("/")} class={textLinkClasses}>
      {t("notFound.home")}
    </a>
  </p>
</section>
