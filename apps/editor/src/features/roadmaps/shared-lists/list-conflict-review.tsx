import { TriangleAlertIcon } from "lucide-react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import { Button } from "@/components/ui/button"
import { DialogBody, DialogClose, DialogFooter } from "@/components/ui/dialog"

/** One field someone else changed, beside this change to it. */
interface ListConflict {
  key: string
  /** The field's name. */
  field: string
  yours: ReactNode
  theirs: ReactNode
  onKeepMine: () => void
  onUseTheirs: () => void
}

export interface ListConflictReviewProps {
  /** That someone else has changed the entry, in its list's own words. */
  title: string
  conflicts: readonly ListConflict[]
}

/**
 * The panel's step for a change to a shared list's entry that someone else's stopped: each
 * field they changed beside this one, to keep or give up one by one, each choice applied
 * as it is made (STY-248 D9). Nothing was written.
 */
export function ListConflictReview({
  title,
  conflicts,
}: ListConflictReviewProps) {
  const { t } = useTranslation()
  return (
    <>
      <DialogBody>
        <DismissibleNotice
          role="alert"
          variant="warning"
          Icon={TriangleAlertIcon}
          title={title}
        >
          <p>{t("roadmaps.sharedLists.refused.description")}</p>
          <ul className="mb-4 flex flex-col gap-4">
            {conflicts.map(
              ({ key, field, yours, theirs, onKeepMine, onUseTheirs }) => (
                <li
                  key={key}
                  className="flex flex-col gap-3 border-t border-border pt-4"
                >
                  <p className="font-bold">{field}</p>
                  <dl className="grid gap-3 sm:grid-cols-2">
                    <ConflictValue
                      label={t("roadmaps.sharedLists.refused.yours")}
                      value={yours}
                    />
                    <ConflictValue
                      label={t("roadmaps.sharedLists.refused.theirs")}
                      value={theirs}
                    />
                  </dl>
                  <div className="flex flex-wrap gap-3">
                    <Button size="sm" onClick={onKeepMine}>
                      {t("roadmaps.sharedLists.refused.keepMine")}{" "}
                      <span className="sr-only">{field}</span>
                    </Button>
                    <Button size="sm" variant="secondary" onClick={onUseTheirs}>
                      {t("roadmaps.sharedLists.refused.useTheirs")}{" "}
                      <span className="sr-only">{field}</span>
                    </Button>
                  </div>
                </li>
              ),
            )}
          </ul>
        </DismissibleNotice>
      </DialogBody>
      <DialogFooter>
        <DialogClose>{t("common.cancel")}</DialogClose>
      </DialogFooter>
    </>
  )
}

function ConflictValue({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border border-border bg-card p-3">
      <dt className="font-bold">{label}</dt>
      <dd className="wrap-anywhere">{value}</dd>
    </div>
  )
}
