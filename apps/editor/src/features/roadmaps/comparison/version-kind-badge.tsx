import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"

import type { ComparedVersion } from "./compared-versions"

const VARIANTS = {
  published: "success",
  latestDraft: "info",
  earlier: "neutral",
} as const

/** Whether a version compared is the published one, the latest draft or an earlier one. */
export function VersionKindBadge({ kind }: Pick<ComparedVersion, "kind">) {
  const { t } = useTranslation()
  return (
    <Badge variant={VARIANTS[kind]}>
      {t(`roadmaps.snapshots.kind.${kind}`)}
    </Badge>
  )
}
