import { untrack } from "svelte"
import { SvelteMap } from "svelte/reactivity"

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
export function useAccessDraft(
  getMember: () => Member,
  getBaseline: () => ReadonlySet<string>,
) {
  let roleDraft = $state<string | null>(null)
  let seenRole = untrack(() => getMember().role.id)
  let toggles = $state.raw<AssignmentToggles>(new SvelteMap())
  let meanwhile = $state.raw<Member["role"] | null>(null)

  $effect.pre(() => {
    const currentRole = getMember().role
    if (currentRole.id !== seenRole) {
      const previousDraft = untrack(() => roleDraft)
      seenRole = currentRole.id
      roleDraft = null
      if (previousDraft !== currentRole.id) {
        toggles = new SvelteMap()
        meanwhile = currentRole
      }
    }
  })

  return {
    /** The role shown chosen. */
    get selected() {
      return roleDraft ?? getMember().role.id
    },
    /** The Admin chose another role than the member's. */
    get roleChanged() {
      return roleDraft !== null && roleDraft !== getMember().role.id
    },
    chooseRole: (roleId: string) => {
      roleDraft = roleId === getMember().role.id ? null : roleId
    },
    get toggles() {
      return toggles
    },
    toggle: (roadmap: Roadmap, checked: boolean) => {
      toggles = toggleRoadmap(toggles, getBaseline(), roadmap, checked)
    },
    /**
     * A save changed the member's role to `roleId`: hold it as theirs, so a read that
     * says otherwise is another Admin's change meanwhile, never a role to send again.
     */
    roleSaved: (roleId: string) => {
      seenRole = roleId
      roleDraft = null
    },
    /** The role another Admin gave the member while the panel was open, if any. */
    get meanwhile() {
      return meanwhile
    },
  }
}
