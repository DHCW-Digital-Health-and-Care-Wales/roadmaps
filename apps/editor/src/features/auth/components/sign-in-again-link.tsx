import { ExternalLinkIcon } from "lucide-react"
import type { ComponentProps } from "react"
import { useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import { cn } from "@/lib/utils"

import { SIGNED_IN_PATH } from "../return-path"

/**
 * Sign-in, coming back to `SIGNED_IN_PATH`: a hash-history address, relative, so it keeps
 * the page's own path (its base path on GitHub Pages). Built here rather than by the
 * router, since the session warning and the reconnect dialog sit above it.
 */
const SIGN_IN_AGAIN_HREF = `#/sign-in?returnTo=${encodeURIComponent(SIGNED_IN_PATH)}`

type SignInAgainLinkProps = Omit<
  ComponentProps<"a">,
  "children" | "href" | "target" | "rel"
>

/**
 * "Sign in again (opens in a new tab)" (STY-109 D11): a plain link to sign-in in a new
 * tab, which comes back to `SIGNED_IN_PATH` once signed in, so this tab keeps everything
 * it holds. When this tab is back in view, the auth client asks who signed in (D9).
 */
export function SignInAgainLink({ className, ...props }: SignInAgainLinkProps) {
  const { t } = useTranslation()
  return (
    <a
      href={SIGN_IN_AGAIN_HREF}
      target="_blank"
      rel="noopener"
      className={
        // Base UI passes the menu item's role and styling to the rendered anchor.
        props.role === "menuitem"
          ? className
          : cn(
              textLinkClasses,
              "inline-flex min-h-8 items-center gap-1.5",
              className,
            )
      }
      {...props}
    >
      {t("auth.api.signInAgain")}{" "}
      <span className="sr-only">{t("layout.opensInNewTab")}</span>
      <ExternalLinkIcon className="size-4 shrink-0" aria-hidden="true" />
    </a>
  )
}
