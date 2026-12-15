<script lang="ts">
  import { CircleAlert } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"

  import { useApiAuth } from "../use-api-auth.svelte.ts"
  import GateCard from "./gate-card.svelte"

  /**
   * The startup session check couldn't answer (STY-109 D16): one calm card in place of the
   * page, with Try again, which asks again. The page's URL stays, so its `returnTo` does.
   */
  const translation = useTranslation()
  const apiAuth = useApiAuth()
  const titleId = $props.id()
</script>

<GateCard aria-labelledby={titleId}>
  <h1 id={titleId} class="flex items-center gap-2 text-heading-l text-pretty">
    <CircleAlert aria-hidden="true" class="size-6 shrink-0" />
    {translation.t("signIn.checkFailed.title")}
  </h1>
  <p class="text-pretty">{translation.t("signIn.checkFailed.description")}</p>
  <Button
    class="w-full"
    onclick={() => {
      void apiAuth.refreshSession()
    }}
  >
    {translation.t("common.tryAgain")}
  </Button>
</GateCard>
