<script lang="ts">
  import { CircleCheck } from "@lucide/svelte"

  import { resolve } from "$app/paths"
  import { buttonVariants } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"

  import GateCard from "../components/gate-card.svelte"

  /**
   * Where a sign-in opened in a new tab lands (STY-109 D11): the person's other tab carries
   * on once it is back in view, so this one says it can be closed, with a way into the
   * roadmaps for anyone who'd rather stay. It never closes itself.
   */
  const translation = useTranslation()
  const titleId = $props.id()
</script>

<GateCard aria-labelledby={titleId}>
  <h1 id={titleId} class="flex items-center gap-2 text-heading-l text-pretty">
    <CircleCheck
      aria-hidden="true"
      class="size-6 shrink-0 text-status-success-fg"
    />
    {translation.t("signIn.signedIn.title")}
  </h1>
  <p class="text-pretty">{translation.t("signIn.signedIn.description")}</p>
  <a href={resolve("/")} class={buttonVariants({ variant: "secondary" })}>
    {translation.t("signIn.signedIn.link")}
  </a>
</GateCard>
