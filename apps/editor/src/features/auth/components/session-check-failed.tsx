import { CircleAlertIcon } from "lucide-react"
import { useId } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"

import { useApiAuth } from "../use-api-auth"
import { GateCard } from "./gate-card"

/**
 * The startup session check couldn't answer (STY-109 D16): one calm card in place of the
 * page, with Try again, which asks again. The page's URL stays, so its `returnTo` does.
 */
export function SessionCheckFailed() {
  const { t } = useTranslation()
  const { refreshSession } = useApiAuth()
  const titleId = useId()

  return (
    <GateCard aria-labelledby={titleId}>
      <h1
        id={titleId}
        className="flex items-center gap-2 text-heading-l text-pretty"
      >
        <CircleAlertIcon aria-hidden="true" className="size-6 shrink-0" />
        {t("signIn.checkFailed.title")}
      </h1>
      <p className="text-pretty">{t("signIn.checkFailed.description")}</p>
      <Button
        className="w-full"
        onClick={() => {
          void refreshSession()
        }}
      >
        {t("common.tryAgain")}
      </Button>
    </GateCard>
  )
}
