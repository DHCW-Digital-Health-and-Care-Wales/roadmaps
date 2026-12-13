import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"

import { assignmentKeysFor } from "@/features/assignments/assignment-queries"

import { useRoadmapKeys } from "../roadmap-scope"

/** The roadmaps checked again since their reads last agreed, in one tenant. */
interface Checked {
  readonly tenantSlug: string | null
  readonly ids: ReadonlySet<string>
}

const NONE: ReadonlySet<string> = new Set()

/**
 * While the roadmaps read and the assignments read disagree about the reader on the
 * roadmaps `disagreeing` names (by id, `reconcileLeads`, STY-170 D22), reads both again:
 * once for each roadmap until its reads agree, so the two reads can't loop, however many
 * roadmaps disagree. A roadmap that agrees and then disagrees anew is checked once more.
 * The roadmaps among them whose check is still to answer.
 */
export function useLeadsCheck(
  disagreeing: readonly string[],
  tenantSlug: string | null,
): ReadonlySet<string> {
  const queryClient = useQueryClient()
  const keys = useRoadmapKeys()
  const [checked, setChecked] = useState<Checked>({ tenantSlug, ids: NONE })
  // A roadmap whose reads agree again, or another tenant's, is checked afresh.
  const held =
    checked.tenantSlug === tenantSlug
      ? [...checked.ids].filter((id) => disagreeing.includes(id))
      : []
  if (checked.tenantSlug !== tenantSlug || held.length !== checked.ids.size) {
    setChecked({ tenantSlug, ids: new Set(held) })
  }

  const unchecked = disagreeing.filter((id) => !held.includes(id)).sort()
  // One string, so the check starts once for each new set of roadmaps to check.
  const due = unchecked.join("\n")
  useEffect(() => {
    if (due === "" || tenantSlug === null) return
    const ids = due.split("\n")
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.list() }),
      queryClient.invalidateQueries({
        queryKey: assignmentKeysFor(tenantSlug),
      }),
    ]).then(() => {
      setChecked((last) =>
        last.tenantSlug === tenantSlug
          ? { tenantSlug, ids: new Set([...last.ids, ...ids]) }
          : last,
      )
    })
  }, [due, tenantSlug, keys, queryClient])
  return new Set(unchecked)
}
