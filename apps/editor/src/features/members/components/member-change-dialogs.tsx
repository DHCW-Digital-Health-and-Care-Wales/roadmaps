import type { TFunction } from "i18next"
import { useRef, type ReactNode } from "react"
import { Trans, useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Invitation } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import { useSessionAction } from "@/features/auth/session-action"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { useChangedRoadmapCount } from "@/features/roadmaps/editing/pending-changes-context"

import type { MemberProblem } from "../use-member-write"

interface QuestionProps {
  title: ReactNode
  description: ReactNode
  /** Render the description as a `<div>` when it holds block children (`<p>`, `<div>`). */
  blockDescription?: boolean
  /** The destructive action's label. */
  confirm?: string
  busy?: boolean
  problem?: string | undefined
  onConfirm?: () => void
  onClose: () => void
  finalFocus: () => HTMLElement | boolean
}

/**
 * A centred question (D6): Cancel takes focus, and a destructive action, when there is
 * one, is the only solid red on the page. Without one, Cancel is its Close.
 */
function Question({
  title,
  description,
  blockDescription = false,
  confirm,
  busy = false,
  problem,
  onConfirm,
  onClose,
  finalFocus,
}: QuestionProps) {
  const { t } = useTranslation()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const act = useSessionAction(() => {
    if (!busy) onConfirm?.()
  })
  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose()
      }}
    >
      <AlertDialogContent initialFocus={cancelRef} finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">{title}</AlertDialogTitle>
          <AlertDialogDescription
            render={blockDescription ? <div /> : undefined}
          >
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {problem && (
          <Alert variant="destructive">
            <AlertContent>
              <AlertDescription>{problem}</AlertDescription>
            </AlertContent>
          </Alert>
        )}
        <AlertDialogFooter>
          {confirm && (
            <Button
              variant="destructive"
              disabled={busy}
              aria-busy={busy}
              onClick={(event) => {
                act(event.currentTarget)
              }}
            >
              {confirm}
            </Button>
          )}
          <AlertDialogCancel ref={cancelRef} disabled={busy}>
            {t(confirm ? "common.cancel" : "common.close")}
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

interface ChangeQuestionProps {
  organisation: LocalisedText
  busy: boolean
  problem: MemberProblem | undefined
  onConfirm: () => void
  onClose: () => void
  finalFocus: () => HTMLElement | boolean
}

/** What a question says of `problem`, which it alone shows: a failure, or an ended session. */
function problemText(
  problem: MemberProblem | undefined,
  failed: "members.remove.failed" | "members.revoke.failed",
  t: TFunction,
): string | undefined {
  if (problem === "failed") return t(failed)
  if (problem === "interrupted") return t("members.manage.interrupted")
  return undefined
}

/** Removing a member (`1B6`), or the signed-in person leaving (D14). */
export function RemoveMemberQuestion({
  member,
  self,
  organisation,
  problem,
  ...props
}: ChangeQuestionProps & { member: Member; self: boolean }) {
  const { t } = useTranslation()
  const changed = useChangedRoadmapCount()
  const components = { organisation: <ContentText value={organisation} /> }
  return (
    <Question
      {...props}
      title={
        <Trans
          i18nKey={self ? "members.remove.titleSelf" : "members.remove.title"}
          values={{ name: member.displayName }}
          components={components}
        />
      }
      blockDescription
      description={
        <>
          <p>
            <Trans
              i18nKey={
                self
                  ? "members.remove.descriptionSelf"
                  : "members.remove.description"
              }
              components={components}
            />
          </p>
          {self && changed > 0 && (
            <p>{t("members.remove.discards", { count: changed })}</p>
          )}
        </>
      }
      confirm={t(self ? "members.remove.confirmSelf" : "members.manage.remove")}
      problem={problemText(problem, "members.remove.failed", t)}
    />
  )
}

/** Revoking an active pending invitation (`2A5`). */
export function RevokeInvitationQuestion({
  invitation,
  problem,
  ...props
}: Omit<ChangeQuestionProps, "organisation"> & { invitation: Invitation }) {
  const { t } = useTranslation()
  const { email } = invitation
  return (
    <Question
      {...props}
      title={t("members.revoke.title", { email })}
      description={t("members.revoke.description", { email })}
      confirm={t("members.revoke.confirm")}
      problem={problemText(problem, "members.revoke.failed", t)}
    />
  )
}

/** Another Admin's change left the organisation with one Admin meanwhile (`1C2`). */
export function LastAdminQuestion({
  organisation,
  onClose,
  finalFocus,
}: Pick<ChangeQuestionProps, "organisation" | "onClose" | "finalFocus">) {
  const { t } = useTranslation()
  return (
    <Question
      title={t("members.lastAdmin.title")}
      description={
        <Trans
          i18nKey="members.lastAdmin.description"
          components={{ organisation: <ContentText value={organisation} /> }}
        />
      }
      onClose={onClose}
      finalFocus={finalFocus}
    />
  )
}
