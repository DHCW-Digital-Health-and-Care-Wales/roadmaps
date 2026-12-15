<script lang="ts">
  import { useTranslation } from "@/i18n"

  import Waiting from "./waiting.svelte"

  /** The API's callback while the session check answers (STY-109 D16). */
  const translation = useTranslation()
</script>

<Waiting label={translation.t("signIn.signingIn")} />
