import { ExternalLinkIcon } from "lucide-react"
import type { ComponentProps, Ref } from "react"
import { useTranslation } from "react-i18next"

import { buttonVariants } from "@/components/ui/button"

import { SIGNED_IN_PATH } from "../return-path"

/**
 * Sign-in, coming back to `SIGNED_IN_PATH`: a hash-history address, relative, so it keeps
 * the page's own path (its base path on GitHub Pages). Built here rather than by the
 * router, since the session warning and the reconnect dialog sit above it.
 */
const SIGN_IN_AGAIN_HREF = `#/sign-in?returnTo=${encodeURIComponent(SIGNED_IN_PATH)}`

export interface SignInAgainLinkProps extends Omit<
  ComponentProps<"a">,
  "children" | "href" | "target" | "rel"
> {
  ref?: Ref<HTMLAnchorElement>
  /** Its look as a button; `null` for a menu item, which brings its own. */
  variant?: "default" | "secondary" | null
  size?: "default" | "sm"
}

/**
 * "Sign in again (opens in a new tab)" (STY-109 D11): a plain link to sign-in in a new
 * tab, which comes back to `SIGNED_IN_PATH` once signed in, so this tab keeps everything
 * it holds. When this tab is back in view, the auth client asks who signed in (D9).
 */
export function SignInAgainLink({
  variant = "default",
  size = "default",
  className,
  ...props
}: SignInAgainLinkProps) {
  const { t } = useTranslation()
  return (
    <a
      href={SIGN_IN_AGAIN_HREF}
      target="_blank"
      rel="noopener"
      className={
        variant === null
          ? className
          : buttonVariants({ variant, size, className })
      }
      {...props}
    >
      {t("auth.api.signInAgain")}{" "}
      <span className="sr-only">{t("layout.opensInNewTab")}</span>
      <ExternalLinkIcon data-icon="inline-end" aria-hidden="true" />
    </a>
  )
}
