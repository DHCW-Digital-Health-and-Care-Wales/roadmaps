import { ArrowRightIcon } from "lucide-react"
import { useLayoutEffect, useRef, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { DialogFooter, DialogTextBody } from "@/components/ui/dialog"
import { useSessionAction } from "@/features/auth/session-action"

import { AffectedRoadmapGroups, AffectedTotals } from "./affected-roadmaps"
import type { ChangeImpact } from "./change-impact"

/** One field changed, its value before and after. */
export interface ChangedField {
  key: string
  field: ReactNode
  from: ReactNode
  to: ReactNode
}

export interface ListChangeConfirmationProps {
  /** The id of the panel's title. */
  labelledBy: string
  changes: readonly ChangedField[]
  /** The roadmaps the change affects: a new one is a new question, shown from its top. */
  impact: ChangeImpact
  /** Anything to know before the question, such as that the roadmaps have changed. */
  notice?: ReactNode
  /** What the change does and when the public site shows it, in its list's own words. */
  children: ReactNode
  confirmLabel: string
  busy: boolean
  /** Whether saving is available. */
  available?: boolean
  onConfirm: () => void
  onBack: () => void
}

/**
 * The panel's step before a change to a shared list's entry that affects roadmaps: what
 * changes, what that comes to, then each roadmap once, by whether the public site shows
 * the change (STY-248 D12). They are named, not linked, as leaving would lose the change.
 * "Back to edit" returns to the form and writes nothing. Confirmed after the session has
 * expired, it asks to reconnect first, then saves (STY-057).
 */
export function ListChangeConfirmation({
  labelledBy,
  changes,
  impact,
  notice,
  children,
  confirmLabel,
  busy,
  available = true,
  onConfirm,
  onBack,
}: ListChangeConfirmationProps) {
  const { t } = useTranslation()
  const confirm = useSessionAction(onConfirm)
  const bodyRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }, [impact])

  return (
    <>
      <DialogTextBody ref={bodyRef} aria-labelledby={labelledBy}>
        {notice}
        <dl className="flex flex-col gap-3">
          {changes.map(({ key, field, from, to }) => (
            <div key={key} className="flex flex-col gap-0.5">
              <dt className="flex items-center gap-2 font-bold">{field}</dt>
              <dd className="wrap-anywhere">
                {from}{" "}
                <ArrowRightIcon
                  aria-hidden="true"
                  className="inline size-[1em]"
                />
                <span className="sr-only">
                  {t("roadmaps.sharedLists.confirm.changesTo")}
                </span>{" "}
                <span className="font-bold">{to}</span>
              </dd>
            </div>
          ))}
        </dl>
        <AffectedTotals impact={impact} />
        {children}
        {impact.usage && (
          <p>{t("roadmaps.sharedLists.confirm.privateEdits")}</p>
        )}
        <AffectedRoadmapGroups impact={impact} />
      </DialogTextBody>
      <DialogFooter>
        <Button
          disabled={busy || !available}
          focusableWhenDisabled
          aria-busy={busy}
          onClick={(event) => {
            confirm(event.currentTarget)
          }}
        >
          {confirmLabel}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onBack}>
          {t("roadmaps.sharedLists.confirm.back")}
        </Button>
      </DialogFooter>
    </>
  )
}
