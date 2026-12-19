import type {
  NavigationCountKey,
  NavigationMenuCountKey,
} from "@/components/layout/navigation-change-summary"

/** Which copy family names the navigation's change count and filter (`STY-219` D2). */
export type NavigationAudience = "sheets" | "editor" | "viewer"

export type NavigationShowingKey =
  | "roadmaps.navigation.showingChanged"
  | "roadmaps.navigation.showingChangesEditor"
  | "roadmaps.navigation.showingChangesViewer"

export interface NavigationAudienceInput {
  isApiMode: boolean
  /** The person holds `roadmaps:edit` or `roadmaps:edit-any` in the current tenant. */
  canEditInTenant: boolean
  /** At least one roadmap in the reconciled list currently shows a private-edit cue. */
  hasPrivateCue: boolean
}

/**
 * Chooses the navigation's count wording for the current mode and role (`STY-219` D2):
 * Google Sheets keeps its existing pending-edit copy; API-mode editors (anyone with edit
 * permission in the tenant or a live private cue) get the combined editor phrasing even
 * when only shared drafts are present; API-mode Viewers get shared-draft-only phrasing.
 */
export function navigationAudience({
  isApiMode,
  canEditInTenant,
  hasPrivateCue,
}: NavigationAudienceInput): NavigationAudience {
  if (!isApiMode) return "sheets"
  return canEditInTenant || hasPrivateCue ? "editor" : "viewer"
}

/** Single-sourced wording keys for every navigation surface per audience (`STY-219` D2). */
export const NAVIGATION_WORDING = {
  sheets: {
    countKey: "layout.navigation.unpublished",
    menuKey: "layout.navigation.menuUnpublished",
    showingKey: "roadmaps.navigation.showingChanged",
  },
  editor: {
    countKey: "layout.navigation.changesEditor",
    menuKey: "layout.navigation.menuChangesEditor",
    showingKey: "roadmaps.navigation.showingChangesEditor",
  },
  viewer: {
    countKey: "layout.navigation.changesViewer",
    menuKey: "layout.navigation.menuChangesViewer",
    showingKey: "roadmaps.navigation.showingChangesViewer",
  },
} as const satisfies Record<
  NavigationAudience,
  {
    readonly countKey: NavigationCountKey
    readonly menuKey: NavigationMenuCountKey
    readonly showingKey: NavigationShowingKey
  }
>
