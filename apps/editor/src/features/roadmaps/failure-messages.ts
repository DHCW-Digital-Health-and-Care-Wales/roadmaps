import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"

import type { AuthMode } from "@/domain/auth/auth-client"
import { useAuth } from "@/features/auth/use-auth"
import {
  SOURCE_WORDED_ERROR_KINDS,
  type AppErrorKind,
  type SourceWordedErrorKind,
} from "@/lib/errors"

/** What a write changes, which names it in the messages that differ: `leads`, a roadmap's assigned leads. */
export type WriteSubject =
  | "lists"
  | "publish"
  | "families"
  | "categories"
  | "organisations"
  | "add"
  | "leads"

/**
 * What couldn't be read: the roadmap list, one roadmap's items, the lists, the members,
 * the assigned leads, or the roadmaps assigned to the reader (on Account).
 */
export type LoadSubject =
  | "roadmaps"
  | "items"
  | "snapshot"
  | "snapshotHistory"
  | "snapshotHistoryMore"
  | "itemHistory"
  | "families"
  | "members"
  | "assignments"
  | "assignedRoadmaps"

const SOURCE_WORDED: ReadonlySet<AppErrorKind> = new Set(
  SOURCE_WORDED_ERROR_KINDS,
)

/** Whether who can put `kind` right differs by data source. */
function isSourceWorded(kind: AppErrorKind): kind is SourceWordedErrorKind {
  return SOURCE_WORDED.has(kind)
}

/**
 * Why a write failed: one message per kind, shared by every surface that writes. Where
 * who can put it right differs by data source, Google Sheets mode names the spreadsheet's
 * owner and API mode an admin (DEF-046 D2). For a roadmap whose edit access
 * was lost, an assigned lead can help too (STY-181).
 */
export function writeFailureMessage(
  t: TFunction,
  source: AuthMode,
  subject: WriteSubject,
  kind: AppErrorKind,
): string {
  if (source === "api" && subject === "publish" && kind === "forbidden") {
    return t("roadmaps.writeFailureApi.publishForbidden")
  }
  if (subject === "publish" && kind === "not-found") {
    return t("roadmaps.writeFailure.publish.not-found")
  }
  if (subject === "add" && kind === "unauthenticated") {
    return t("roadmaps.writeFailure.add.unauthenticated")
  }
  const action = t(`roadmaps.writeFailure.action.${subject}`)
  if (source === "api" && isSourceWorded(kind)) {
    return t(`roadmaps.writeFailureApi.${kind}`, { action })
  }
  if ((subject === "publish" || subject === "add") && kind === "invalid-data") {
    return t(`roadmaps.writeFailure.${subject}.invalid-data`)
  }
  return t(`roadmaps.writeFailure.${kind}`, { action })
}

/**
 * Why roadmaps, a roadmap's items, the lists or the members couldn't be read, in words
 * chosen by the error's kind and, where who can put it right differs, the data source
 * (DEF-046 D2).
 */
export function loadFailureMessage(
  t: TFunction,
  source: AuthMode,
  subject: LoadSubject,
  kind: AppErrorKind,
): string {
  if (source === "api" && isSourceWorded(kind)) {
    return t(`errorsApi.${kind}`)
  }
  // `errors.invalid-data` is about the roadmap list; a roadmap's items have their own.
  if (subject === "items" && kind === "invalid-data") {
    return t("roadmaps.items.invalidData")
  }
  // `errors.invalid-response` names the roadmap data; the members have their own.
  if (subject === "members" && kind === "invalid-response") {
    return t("members.invalidResponse")
  }
  return t(`errors.${kind}`)
}

/** Why a write or a read failed, by kind: the hook's answer, for a helper it is passed to. */
export interface FailureMessages {
  write: (subject: WriteSubject, kind: AppErrorKind) => string
  load: (subject: LoadSubject, kind: AppErrorKind) => string
}

/** The failure messages, in the language shown and the words of the tab's data source. */
export function useFailureMessages(): FailureMessages {
  const { t } = useTranslation()
  const { mode } = useAuth()
  return {
    write: (subject: WriteSubject, kind: AppErrorKind) =>
      writeFailureMessage(t, mode, subject, kind),
    load: (subject: LoadSubject, kind: AppErrorKind) =>
      loadFailureMessage(t, mode, subject, kind),
  }
}
