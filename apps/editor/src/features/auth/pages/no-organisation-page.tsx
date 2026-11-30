import { Link } from "@tanstack/react-router"
import { useId } from "react"
import { useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import { Button } from "@/components/ui/button"
import type { ApiSession } from "@/domain/auth/api-session"

import { GateCard } from "../components/gate-card"
import { useRequestDisconnect } from "../disconnect-request"

export interface NoOrganisationPageProps {
  session: ApiSession
}

/**
 * Signed in with no organisation (STY-109 D4): a calm card saying who is signed in, that
 * an admin's invitation is the way in, and the two things left to do.
 */
export function NoOrganisationPage({ session }: NoOrganisationPageProps) {
  const { t } = useTranslation()
  const signOut = useRequestDisconnect()
  const titleId = useId()

  return (
    <GateCard aria-labelledby={titleId}>
      <p className="text-body-xs text-muted-foreground">
        {t("signIn.noOrganisation.signedInAs", {
          name: session.displayName,
        })}
      </p>
      <h1 id={titleId} className="text-heading-l text-pretty">
        {t("signIn.noOrganisation.title")}
      </h1>
      <p className="text-pretty">{t("signIn.noOrganisation.description")}</p>
      <p>
        <Link to="/account" className={textLinkClasses}>
          {t("signIn.noOrganisation.account")}
        </Link>
      </p>
      <Button variant="secondary" className="w-full" onClick={signOut}>
        {t("auth.api.signOut")}
      </Button>
    </GateCard>
  )
}
