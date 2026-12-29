import { InfoIcon, LoaderCircleIcon } from "lucide-react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

/** While a history's first page is read. */
export function HistoryLoading({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="flex flex-col gap-3">
      <div className="flex items-center gap-2 text-body-xs text-muted-foreground">
        <LoaderCircleIcon
          aria-hidden="true"
          className="size-4 shrink-0 animate-spin"
        />
        <span>{children}</span>
      </div>
      <div aria-hidden="true" className="flex flex-col gap-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    </div>
  )
}

/** In place of a history the reader may not see, without saying why. */
export function HistoryUnavailable({ children }: { children: ReactNode }) {
  return (
    <Alert variant="info" role="status">
      <InfoIcon aria-hidden="true" />
      <AlertContent>
        <AlertDescription>{children}</AlertDescription>
      </AlertContent>
    </Alert>
  )
}

/** Asks for the next page of older versions, at a history's foot. */
export function LoadOlderButton({
  loading,
  connected,
  onLoad,
}: {
  loading: boolean
  connected: boolean
  onLoad: () => void
}) {
  const { t } = useTranslation()
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      disabled={loading || !connected}
      focusableWhenDisabled
      aria-busy={loading}
      onClick={onLoad}
    >
      {loading && (
        <LoaderCircleIcon
          data-icon="inline-start"
          aria-hidden="true"
          className="animate-spin"
        />
      )}
      {loading
        ? t("roadmaps.snapshots.history.loadingOlder")
        : t("roadmaps.snapshots.history.loadOlder")}
    </Button>
  )
}
