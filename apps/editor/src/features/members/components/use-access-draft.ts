import { useState } from "react"

import type { Member } from "@/domain/members/member"
import type { Roadmap } from "@/domain/roadmap/roadmap"

import { toggleRoadmap, type AssignmentToggles } from "../assignment-draft"

/**
 * What the Admin changed in `Manage member` (STY-169 D7), as intent: the role chosen,
 * sent only if changed in this panel, and the roadmaps ticked or unticked over
 * `baseline`. Another Admin's role change under the open panel resets both, saying so
 * (`meanwhile`), so a retry never puts back a role or assignments chosen before it; the
 * panel's own role change, once read back, simply stands.
 */
export function useAccessDraft(member: Member, baseline: ReadonlySet<string>) {
  const [roleDraft, setRoleDraft] = useState<string | null>(null)
  const [seenRole, setSeenRole] = useState(member.role.id)
  const [toggles, setToggles] = useState<AssignmentToggles>(() => new Map())
  const [meanwhile, setMeanwhile] = useState<Member["role"] | null>(null)
  if (member.role.id !== seenRole) {
    setSeenRole(member.role.id)
    setRoleDraft(null)
    if (roleDraft !== member.role.id) {
      setToggles(new Map())
      setMeanwhile(member.role)
    }
  }
  return {
    /** The role shown chosen. */
    selected: roleDraft ?? member.role.id,
    /** The Admin chose another role than the member's. */
    roleChanged: roleDraft !== null && roleDraft !== member.role.id,
    chooseRole: (roleId: string) => {
      setRoleDraft(roleId === member.role.id ? null : roleId)
    },
    toggles,
    toggle: (roadmap: Roadmap, checked: boolean) => {
      setToggles((before) => toggleRoadmap(before, baseline, roadmap, checked))
    },
    /**
     * A save changed the member's role to `roleId`: hold it as theirs, so a read that
     * says otherwise is another Admin's change meanwhile, never a role to send again.
     */
    roleSaved: (roleId: string) => {
      setSeenRole(roleId)
      setRoleDraft(null)
    },
    /** The role another Admin gave the member while the panel was open, if any. */
    meanwhile,
  }
}
