import { useQueryClient } from "@tanstack/svelte-query"
import { untrack } from "svelte"
import { SvelteSet } from "svelte/reactivity"

import { assignmentKeysFor } from "@/features/assignments/assignment-queries.svelte.ts"

import { useRoadmapKeys } from "../roadmap-scope.svelte.ts"
import { JOIN_READ } from "./roadmap-queries"

const NONE: ReadonlySet<string> = new SvelteSet()

/**
 * While the roadmaps read and the assignments read disagree about the reader on the
 * roadmaps `disagreeing` names (by id, `reconcileLeads`, STY-170 D22), reads both again:
 * once for each roadmap until its reads agree, so the two reads can't loop, however many
 * roadmaps disagree. A check under way is never started again, nor cancelled by another:
 * a roadmap one read settles first leaves the rest to that check's answer. A roadmap
 * that agrees and then disagrees anew is checked once more. Returns `{ current }` with
 * the roadmaps among them whose check is still to answer.
 */
export function useLeadsCheck(
  disagreeing: readonly string[] | (() => readonly string[]),
  tenantSlug: string | null | (() => string | null),
): { readonly current: ReadonlySet<string> } {
  const queryClient = useQueryClient()
  const keys = useRoadmapKeys()
  const getDisagreeing =
    typeof disagreeing === "function" ? disagreeing : () => disagreeing
  const getSlug =
    typeof tenantSlug === "function" ? tenantSlug : () => tenantSlug

  let checkedTenant = $state<string | null>(untrack(() => getSlug()))
  let checked = $state.raw<ReadonlySet<string>>(NONE)
  let checking = $state.raw<ReadonlySet<string>>(NONE)

  const slug = $derived(getSlug())
  const currentDisagreeing = $derived(getDisagreeing())
  // A roadmap whose reads agree again is checked afresh; another tenant's, all of them.
  const ours = $derived(checkedTenant === slug)
  const held = $derived(
    ours ? [...checked].filter((id) => currentDisagreeing.includes(id)) : [],
  )

  $effect.pre(() => {
    if (!ours || held.length !== checked.size) {
      checkedTenant = slug
      checked = new SvelteSet(held)
      if (!ours) checking = NONE
    }
  })

  const unanswered = $derived(
    currentDisagreeing.filter((id) => !held.includes(id)),
  )
  const currentChecking = $derived(ours ? checking : NONE)
  // One string, so a check starts once for each new set of roadmaps to check.
  const due = $derived(
    unanswered
      .filter((id) => !currentChecking.has(id))
      .sort()
      .join("\n"),
  )

  $effect(() => {
    const currentDue = due
    const currentSlug = slug
    if (currentDue === "" || currentSlug === null) return
    const ids = currentDue.split("\n")
    const listKey = untrack(() => keys.current.list())
    checking = new SvelteSet([...untrack(() => checking), ...ids])
    // Each joins a read under way rather than cancelling it: its answer may agree.
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: listKey }, JOIN_READ),
      queryClient.invalidateQueries(
        { queryKey: assignmentKeysFor(currentSlug) },
        JOIN_READ,
      ),
    ]).then(() => {
      if (checkedTenant !== currentSlug) return
      checked = new SvelteSet([...checked, ...ids])
      checking = new SvelteSet([...checking].filter((id) => !ids.includes(id)))
    })
  })

  const unansweredSet = $derived<ReadonlySet<string>>(new SvelteSet(unanswered))
  return {
    get current() {
      return unansweredSet
    },
  }
}
