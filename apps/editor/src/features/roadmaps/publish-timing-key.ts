import type { ParseKeys } from "i18next"

import type { AuthMode } from "@/domain/auth/auth-client"
import { useAuth } from "@/features/auth/use-auth"

/**
 * The eleven publish, unpublish, list-change and list-match keys whose timing phrase
 * differs by data source: Google Sheets promises its nightly update; API mode stays
 * neutral because the public site's deploy owns its rebuild schedule (DEF-058 D1).
 */
export const PUBLISH_TIMING_KEYS = {
  "roadmaps.lists.match.confirm.description":
    "roadmaps.lists.match.confirm.descriptionApi",
  "roadmaps.lists.match.notice.matchedPublic":
    "roadmaps.lists.match.notice.matchedPublicApi",
  "roadmaps.publishRoadmap.confirm.note.publish":
    "roadmaps.publishRoadmap.confirm.note.publishApi",
  "roadmaps.publishRoadmap.confirm.note.unpublish":
    "roadmaps.publishRoadmap.confirm.note.unpublishApi",
  "roadmaps.publishRoadmap.notice.published":
    "roadmaps.publishRoadmap.notice.publishedApi",
  "roadmaps.publishRoadmap.notice.savedAndPublished":
    "roadmaps.publishRoadmap.notice.savedAndPublishedApi",
  "roadmaps.publishRoadmap.notice.unpublished":
    "roadmaps.publishRoadmap.notice.unpublishedApi",
  "roadmaps.publish.dialog.note.publish":
    "roadmaps.publish.dialog.note.publishApi",
  "roadmaps.publish.notice.published": "roadmaps.publish.notice.publishedApi",
  "roadmaps.sharedLists.confirm.public":
    "roadmaps.sharedLists.confirm.publicApi",
  "roadmaps.sharedLists.notice.changedPublic":
    "roadmaps.sharedLists.notice.changedPublicApi",
} as const satisfies Partial<Record<ParseKeys, ParseKeys>>

export type PublishTimingKey = keyof typeof PUBLISH_TIMING_KEYS

/** Picks the data source's wording for a publish-timing key: neutral in API mode, nightly in Sheets. */
export function publishTimingKey<K extends PublishTimingKey>(
  mode: AuthMode,
  key: K,
): K | (typeof PUBLISH_TIMING_KEYS)[K] {
  return mode === "api" ? PUBLISH_TIMING_KEYS[key] : key
}

/** Returns a selector for the tab's data source, usable with both `t()` and `<Trans>`. */
export function usePublishTimingKey(): <K extends PublishTimingKey>(
  key: K,
) => K | (typeof PUBLISH_TIMING_KEYS)[K] {
  const { mode } = useAuth()
  return (key) => publishTimingKey(mode, key)
}
