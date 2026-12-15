<script lang="ts">
  import type { i18n, ParseKeys } from "i18next"

  import { useI18n, useLanguage, useTranslation } from "./index"

  interface Props {
    labelKey?: ParseKeys | undefined
    onInstance?: ((instance: i18n) => void) | undefined
  }

  const { labelKey = "auth.connect", onInstance }: Props = $props()

  const { t } = useTranslation()
  const language = useLanguage()
  const instance = useI18n()

  $effect(() => {
    onInstance?.(instance)
  })
</script>

<span data-testid="lang">{language.current}</span>
<span data-testid="label">{t(labelKey)}</span>
