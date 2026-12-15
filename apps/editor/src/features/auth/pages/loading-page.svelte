<script lang="ts">
  import { useTranslation } from "@/i18n"

  import Waiting from "./waiting.svelte"

  /**
   * What a page shows while the startup session check answers (STY-109 D16): the router's
   * pending page, in the header-only shell.
   */
  const translation = useTranslation()
</script>

<Waiting label={translation.t("common.loading")} />
