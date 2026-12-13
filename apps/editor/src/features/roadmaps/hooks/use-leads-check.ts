import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"

import { assignmentKeysFor } from "@/features/assignments/assignment-queries"

import { useRoadmapKeys } from "../roadmap-scope"
import { JOIN_READ } from "./roadmap-queries"

/** The roadmaps checked again since their reads last agreed, and those being checked. */
interface Checks {
  readonly tenantSlug: string | null
  readonly checked: ReadonlySet<string>
  readonly checking: ReadonlySet<string>
}

const NONE: ReadonlySet<string> = new Set()

/**
 * While the roadmaps read and the assignments read disagree about the reader on the
 * roadmaps `disagreeing` names (by id, `reconcileLeads`, STY-170 D22), reads both again:
 * once for each roadmap until its reads agree, so the two reads can't loop, however many
 * roadmaps disagree. A check under way is never started again, nor cancelled by another:
 * a roadmap one read settles first leaves the rest to that check's answer. A roadmap
 * that agrees and then disagrees anew is checked once more. The roadmaps among them
 * whose check is still to answer.
 */
export function useLeadsCheck(
  disagreeing: readonly string[],
  tenantSlug: string | null,
): ReadonlySet<string> {
  const queryClient = useQueryClient()
  const keys = useRoadmapKeys()
  const [checks, setChecks] = useState<Checks>({
    tenantSlug,
    checked: NONE,
    checking: NONE,
  })
  // A roadmap whose reads agree again is checked afresh; another tenant's, all of them.
  const ours = checks.tenantSlug === tenantSlug
  const held = ours
    ? [...checks.checked].filter((id) => disagreeing.includes(id))
    : []
  if (!ours || held.length !== checks.checked.size) {
    setChecks({
      tenantSlug,
      checked: new Set(held),
      checking: ours ? checks.checking : NONE,
    })
  }

  const unanswered = disagreeing.filter((id) => !held.includes(id))
  const checking = ours ? checks.checking : NONE
  // One string, so a check starts once for each new set of roadmaps to check.
  const due = unanswered
    .filter((id) => !checking.has(id))
    .sort()
    .join("\n")
  useEffect(() => {
    if (due === "" || tenantSlug === null) return
    const ids = due.split("\n")
    const ofTenant = (change: (last: Checks) => Checks) => {
      setChecks((last) =>
        last.tenantSlug === tenantSlug ? change(last) : last,
      )
    }
    ofTenant((last) => ({
      ...last,
      checking: new Set([...last.checking, ...ids]),
    }))
    // Each joins a read under way rather than cancelling it: its answer may agree.
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.list() }, JOIN_READ),
      queryClient.invalidateQueries(
        { queryKey: assignmentKeysFor(tenantSlug) },
        JOIN_READ,
      ),
    ]).then(() => {
      ofTenant((last) => ({
        tenantSlug,
        checked: new Set([...last.checked, ...ids]),
        checking: new Set([...last.checking].filter((id) => !ids.includes(id))),
      }))
    })
  }, [due, tenantSlug, keys, queryClient])
  return new Set(unanswered)
}
