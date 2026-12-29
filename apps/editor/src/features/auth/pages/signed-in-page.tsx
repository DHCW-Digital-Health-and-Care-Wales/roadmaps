import { Link } from "@tanstack/react-router"
import { CircleCheckIcon } from "lucide-react"
import { useId } from "react"
import { useTranslation } from "react-i18next"

import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { GateCard } from "../components/gate-card"

/**
 * Where a sign-in opened in a new tab lands (STY-109 D11): the person's other tab carries
 * on once it is back in view, so this one says it can be closed, with a way into the
 * roadmaps for anyone who'd rather stay. It never closes itself.
 */
export function SignedInPage() {
  const { t } = useTranslation()
  const titleId = useId()

  return (
    <GateCard aria-labelledby={titleId}>
      <h1
        id={titleId}
        className="flex items-center gap-2 text-heading-l text-pretty"
      >
        <CircleCheckIcon
          aria-hidden="true"
          className="size-6 shrink-0 text-status-success-fg"
        />
        {t("signIn.signedIn.title")}
      </h1>
      <p className="text-pretty">{t("signIn.signedIn.description")}</p>
      {/* cn removes the base transparent border so the secondary outline shows. */}
      <Link to="/" className={cn(buttonVariants({ variant: "secondary" }))}>
        {t("signIn.signedIn.link")}
      </Link>
    </GateCard>
  )
}
