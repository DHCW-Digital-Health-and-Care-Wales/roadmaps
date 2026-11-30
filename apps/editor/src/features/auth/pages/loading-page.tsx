import { LoaderCircleIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

/**
 * What a page shows while the startup session check answers (STY-109 D16): the router's
 * pending page, in the header-only shell.
 */
export function LoadingPage() {
  const { t } = useTranslation()
  return <Waiting label={t("common.loading")} />
}

/** A calm, centred "waiting" line, announced politely. */
export function Waiting({ label }: { label: string }) {
  return (
    <p
      role="status"
      className="mx-auto flex items-center gap-2 py-8 text-body text-muted-foreground"
    >
      <LoaderCircleIcon aria-hidden="true" className="size-5 animate-spin" />
      {label}
    </p>
  )
}
