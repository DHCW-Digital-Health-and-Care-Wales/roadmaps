import { GlobeIcon, LayoutGridIcon, UsersIcon } from "lucide-react"

/**
 * The workspace's pages beside its roadmaps, each open to every member, as the sidebar and
 * the header's search name them (STY-054, STY-113 D3, STY-323 S4). `members` is API mode's.
 */
export const WORKSPACE_PAGES = {
  home: { nameKey: "roadmaps.navigation.all", icon: LayoutGridIcon },
  families: { nameKey: "roadmaps.familiesLink", icon: GlobeIcon },
  members: { nameKey: "members.link", icon: UsersIcon },
} as const
