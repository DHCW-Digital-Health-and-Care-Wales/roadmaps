import { useTranslation } from "react-i18next"

import { Waiting } from "./loading-page"

/** The API's callback while the session check answers (STY-109 D16). */
export function SigningInPage() {
  const { t } = useTranslation()
  return <Waiting label={t("signIn.signingIn")} />
}
