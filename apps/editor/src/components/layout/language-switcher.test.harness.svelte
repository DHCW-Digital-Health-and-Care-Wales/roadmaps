<svelte:options runes={true} />

<script lang="ts">
  import { useTranslation } from "@/i18n"

  import LanguageSwitcher from "./language-switcher.svelte"

  const { t } = useTranslation()
</script>

<LanguageSwitcher />
<p>{t("auth.connect")}</p>
