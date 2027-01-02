import type { TFunction } from "i18next"

import type { SnapshotAuthor } from "@/domain/roadmap/roadmap-snapshot"

/** The name to show for a snapshot's author: `null` for no person, or none that can be shown. */
export function snapshotAuthorName(author: SnapshotAuthor): string | null {
  const name = author.kind === "person" ? author.displayName?.trim() : undefined
  return name === "" ? null : (name ?? null)
}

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
    case "person":
      return (
        snapshotAuthorName(author) ?? t("roadmaps.snapshots.author.unavailable")
      )
  }
}
