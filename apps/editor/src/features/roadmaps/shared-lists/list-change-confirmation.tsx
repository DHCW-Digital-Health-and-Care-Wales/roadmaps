import { ArrowRightIcon } from "lucide-react"
import { useId, useLayoutEffect, useRef, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { DialogFooter, DialogTextBody } from "@/components/ui/dialog"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useSessionAction } from "@/features/auth/session-action"
import { useLanguage } from "@/i18n"

import { ContentText } from "../components/content-text"
import { titleOrder } from "../title-order"
import {
  countOf,
  type AffectedRoadmaps,
  type ChangeImpact,
} from "./change-impact"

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
  const { published, unpublished, usage } = impact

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
        {usage && (
          <div className="flex flex-wrap gap-x-6 gap-y-1 font-bold">
            {countOf(published) > 0 && (
              <p>
                {usage.items
                  ? t("roadmaps.sharedLists.confirm.publishedVersionItems", {
                      items: usage.items.published,
                      roadmaps: countOf(published),
                    })
                  : t("roadmaps.sharedLists.confirm.publishedVersions", {
                      total: countOf(published),
                    })}
              </p>
            )}
            {usage.drafts > 0 && (
              <p>
                {usage.items
                  ? t("roadmaps.sharedLists.confirm.sharedDraftItems", {
                      items: usage.items.drafts,
                      roadmaps: usage.drafts,
                    })
                  : t("roadmaps.sharedLists.confirm.sharedDrafts", {
                      total: usage.drafts,
                    })}
              </p>
            )}
          </div>
        )}
        {children}
        {usage && <p>{t("roadmaps.sharedLists.confirm.privateEdits")}</p>}
        <RoadmapGroup
          heading={t("roadmaps.sharedLists.confirm.published")}
          affected={published}
          counted={usage?.items !== undefined}
          notInDraft={usage?.notInDraft}
        />
        <RoadmapGroup
          heading={t(
            usage
              ? "roadmaps.sharedLists.confirm.draftsOnly"
              : "roadmaps.sharedLists.confirm.notPublished",
          )}
          affected={unpublished}
          counted={usage?.items !== undefined}
        />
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

function RoadmapGroup({
  heading,
  affected,
  counted,
  notInDraft,
}: {
  heading: string
  affected: AffectedRoadmaps
  /** Whether its heading counts them, as beside item counts (STY-246 D11). */
  counted: boolean
  notInDraft?: ReadonlySet<Roadmap> | undefined
}) {
  const { t } = useTranslation()
  const headingId = useId()
  const language = useLanguage()
  if (countOf(affected) === 0) return null
  const { roadmaps, others } = affected
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1.5">
      <h3 id={headingId} className="font-bold">
        {counted
          ? t("roadmaps.sharedLists.counted", {
              name: heading,
              total: countOf(affected),
            })
          : heading}
      </h3>
      <ul className="flex list-disc flex-col gap-1.5 pl-5">
        {roadmaps.toSorted(titleOrder(language)).map((roadmap) => (
          <li key={roadmap.id} className="wrap-anywhere">
            <ContentText value={roadmap.title} />
            {notInDraft?.has(roadmap) && (
              <>
                {" "}
                <span className="text-muted-foreground">
                  {t("roadmaps.sharedLists.confirm.notInDraft")}
                </span>
              </>
            )}
          </li>
        ))}
        {others > 0 && (
          <li>{t("roadmaps.sharedLists.confirm.others", { count: others })}</li>
        )}
      </ul>
    </section>
  )
}
