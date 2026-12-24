import { TriangleAlertIcon } from "lucide-react"
import { useLayoutEffect, useRef } from "react"
import { useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DialogFooter, DialogTextBody } from "@/components/ui/dialog"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useSessionAction } from "@/features/auth/session-action"

import { ContentText } from "../components/content-text"
import { usePublishTimingKey } from "../publish-timing-key"
import { FamiliesUnavailable } from "./families-unavailable"

export interface FamilyChangeConfirmationProps {
  /** The id of the panel's title. */
  labelledBy: string
  /** The roadmaps the change rewrites: a new list is a new question, shown from its top. */
  members: readonly Roadmap[]
  /** Whether a re-read found these roadmaps different from those confirmed (S8). */
  membersChanged: boolean
  busy: boolean
  /** Whether saving is available: only with a usable family list (S7). */
  available: boolean
  onConfirm: () => void
  onBack: () => void
}

/**
 * The panel's step before a change that rewrites roadmaps, naming each and marking those
 * published, and when the public site shows it (S3). Says nothing about Welsh (S9).
 * "Back to edit" returns to the form and writes nothing. Confirmed after the session has
 * expired, it asks to reconnect first, then saves (STY-057).
 */
export function FamilyChangeConfirmation({
  labelledBy,
  members,
  membersChanged,
  busy,
  available,
  onConfirm,
  onBack,
}: FamilyChangeConfirmationProps) {
  const { t } = useTranslation()
  const timingKey = usePublishTimingKey()
  const published = members.some((roadmap) => roadmap.published)
  const confirm = useSessionAction(onConfirm)
  const bodyRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }, [members])

  return (
    <>
      <DialogTextBody ref={bodyRef} aria-labelledby={labelledBy}>
        {!available && <FamiliesUnavailable role="alert" />}
        {membersChanged && (
          <Alert variant="warning">
            <TriangleAlertIcon aria-hidden="true" />
            <AlertContent>
              <AlertDescription>
                {t("roadmaps.families.confirm.membersChanged")}
              </AlertDescription>
            </AlertContent>
          </Alert>
        )}
        <p>
          {t("roadmaps.families.confirm.roadmaps", { count: members.length })}
        </p>
        {members.length > 0 && (
          <>
            <ul className="flex list-disc flex-col gap-1.5 pl-5">
              {members.map((roadmap) => (
                <li key={roadmap.id} className="wrap-anywhere">
                  <span className="font-bold">
                    <ContentText value={roadmap.title} />
                  </span>
                  {roadmap.published && (
                    <>
                      {" "}
                      <Badge variant="info">
                        {t("roadmaps.families.published")}
                      </Badge>
                    </>
                  )}
                </li>
              ))}
            </ul>
            <p>
              {t(
                published
                  ? timingKey("roadmaps.families.confirm.public")
                  : "roadmaps.families.confirm.notPublic",
              )}
            </p>
          </>
        )}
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
          {t("roadmaps.families.confirm.action")}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onBack}>
          {t("roadmaps.families.confirm.back")}
        </Button>
      </DialogFooter>
    </>
  )
}
