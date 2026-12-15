<script lang="ts" module>
  import type { HTMLAnchorAttributes } from "svelte/elements"

  export interface SignInAgainLinkProps extends Omit<
    HTMLAnchorAttributes,
    "children" | "href" | "target" | "rel" | "class"
  > {
    ref?: HTMLAnchorElement | null | undefined
    /** Its look as a button; `null` for a menu item, which brings its own. */
    variant?: "default" | "secondary" | null | undefined
    size?: "default" | "sm" | undefined
    class?: string | undefined
  }
</script>

<script lang="ts">
  import { ExternalLink } from "@lucide/svelte"

  import { resolve } from "$app/paths"
  import { buttonVariants } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"
  import { withSearch } from "@/lib/resolve-route"
  import { cn } from "@/lib/utils"

  import { SIGNED_IN_PATH } from "../return-path"

  /**
   * Sign-in, coming back to `SIGNED_IN_PATH`: resolved via `$app/paths` `resolve()`, which
   * is pure (no router-context dependency) and returns a relative hash address (`#/sign-in`)
   * in hash mode so it works above the router and keeps any base path.
   */
  const SIGN_IN_AGAIN_HREF = withSearch(resolve("/(gate)/sign-in"), {
    returnTo: SIGNED_IN_PATH,
  })

  let {
    ref = $bindable(null),
    variant = "default",
    size = "default",
    class: className,
    ...restProps
  }: SignInAgainLinkProps = $props()

  const translation = useTranslation()
</script>

<a
  bind:this={ref}
  href={SIGN_IN_AGAIN_HREF}
  target="_blank"
  rel="noopener"
  class={variant === null
    ? className
    : cn(buttonVariants({ variant, size }), className)}
  {...restProps}
>
  {translation.t("auth.api.signInAgain")}
  <span class="sr-only">{translation.t("layout.opensInNewTab")}</span>
  <ExternalLink data-icon="inline-end" aria-hidden="true" />
</a>
