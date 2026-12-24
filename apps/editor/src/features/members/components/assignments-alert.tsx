import { Fragment } from "react"
import { Trans, useTranslation } from "react-i18next"

import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { roleName } from "@/features/auth/role-name"
import { ContentText } from "@/features/roadmaps/components/content-text"

import type { AssignmentsProblem } from "../assignment-writes"

/** A save stopped by an assignment write (D7): what failed, and what saved before it. */
export function AssignmentsAlert({
  problem,
  name,
}: {
  problem: AssignmentsProblem
  name: string
}) {
  const { t } = useTranslation()
  const { failed, saved, role } = problem
  const savedAny =
    role !== null || saved.assign.length + saved.unassign.length > 0
  // An unconfirmed write may have landed, so nothing says that it didn't.
  const titled = savedAny && failed.why !== "unconfirmed"
  const roadmap = <ContentText value={failed.roadmap.title} />
  const key =
    failed.why === "failed"
      ? failed.write === "assign"
        ? "failedAssign"
        : "failedUnassign"
      : failed.why
  return (
    <Alert variant="destructive">
      <AlertContent>
        {titled && (
          <AlertTitle>{t("members.manage.assignments.title")}</AlertTitle>
        )}
        <AlertDescription className="wrap-anywhere">
          <p>
            <Trans
              i18nKey={`members.manage.assignments.${key}`}
              values={{ name }}
              components={{ roadmap }}
            />
          </p>
          {role && (
            <p>
              {t("members.notice.roleChanged", {
                name,
                role: roleName(role, t),
              })}
            </p>
          )}
          {saved.assign.length > 0 && (
            <p>
              <Trans
                i18nKey="members.manage.assignments.assigned"
                components={{ roadmaps: <TitleList roadmaps={saved.assign} /> }}
              />
            </p>
          )}
          {saved.unassign.length > 0 && (
            <p>
              <Trans
                i18nKey="members.manage.assignments.unassigned"
                components={{
                  roadmaps: <TitleList roadmaps={saved.unassign} />,
                }}
              />
            </p>
          )}
        </AlertDescription>
      </AlertContent>
    </Alert>
  )
}

/** Roadmaps' titles, one after another, each marked in its own language. */
function TitleList({ roadmaps }: { roadmaps: readonly Roadmap[] }) {
  const { t } = useTranslation()
  return roadmaps.map((roadmap, index) => (
    <Fragment key={roadmap.id}>
      {index > 0 && t("common.nameList.separator")}
      <ContentText value={roadmap.title} />
    </Fragment>
  ))
}
