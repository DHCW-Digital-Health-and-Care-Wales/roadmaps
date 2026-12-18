import type { TFunction } from "i18next"

import type { SnapshotAuthor } from "@/domain/roadmap/roadmap-snapshot"

/**
 * Localised label for a snapshot's author (`STY-184` D5, `STY-229` S2): a person's
 * display name when present, or the localised label for `"system"`, `"platform_job"`,
 * or a missing name (`"Name unavailable"`).
 */
export function formatSnapshotAuthor(
  author: SnapshotAuthor,
  t: TFunction,
): string {
  switch (author.kind) {
    case "system":
      return t("roadmaps.snapshots.author.system")
    case "platform_job":
      return t("roadmaps.snapshots.author.platformJob")
    case "person": {
      const name = author.displayName?.trim()
      return name !== undefined && name.length > 0
        ? name
        : t("roadmaps.snapshots.author.unavailable")
    }
  }
}
