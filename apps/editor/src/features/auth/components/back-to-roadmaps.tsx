import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import { apiSessionOf } from "@/domain/auth/auth-client"

import { useAuth } from "../use-auth"

/**
 * The way back for someone signed in, on a gate page they reached by a refusal or an
 * invitation (STY-109 D11, STY-112 D16): their roadmaps, or, with no organisation, their
 * account. Nothing for anyone not signed in.
 */
export function BackToRoadmaps() {
  const { t } = useTranslation()
  const session = apiSessionOf(useAuth().state)
  if (!session) return null
  return session.memberships.length > 0 ? (
    <Link to="/" className={textLinkClasses}>
      {t("signIn.backToRoadmaps")}
    </Link>
  ) : (
    <Link to="/account" className={textLinkClasses}>
      {t("signIn.noOrganisation.account")}
    </Link>
  )
}
