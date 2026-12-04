import {
  useIsMutating,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"

import type { NewRoadmapInput } from "@/domain/roadmap/new-roadmap"
import type { Roadmap } from "@/domain/roadmap/roadmap"

import { repositoryInScope } from "../repository-in-scope"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useReadBackOrHold, writeAnswer } from "../write-hold/hold-after-write"
import { useRoadmapKeys } from "../roadmap-scope"
import { patchQueryData } from "./use-publish-roadmap-changes"

/** The add's mutation key, so the dialog can tell one is under way. */
const ADD_ROADMAP_KEY = ["add-roadmap"] as const

/**
 * Adds a roadmap (STY-041), written at once and never retried. A roadmap added joins the
 * cached list at once, keeping the list's age, so its page opens without waiting for a
 * read; items read earlier under its address were a removed roadmap's, and are
 * forgotten. Whatever the write came to, the list is then read again; so are the family
 * and category lists once a choice was no longer listed. Once a roadmap added isn't read
 * back, or the answer was lost, the app is held until a Refresh reads it (DEF-015).
 * What its answer patches, reads and holds is the scope it was made in, though the tab
 * may have moved to another tenant by the time it answers (STY-129 S3).
 */
export function useAddRoadmap() {
  const repository = useRoadmapRepository()
  const queryClient = useQueryClient()
  const keys = useRoadmapKeys()
  const readBackOrHold = useReadBackOrHold()
  return useMutation({
    mutationKey: ADD_ROADMAP_KEY,
    mutationFn: (input: NewRoadmapInput) =>
      repositoryInScope(repository).addRoadmap(input),
    retry: false,
    // The scope the add is made in, for its answer (STY-129 S3).
    onMutate: () => ({ keys, readBackOrHold }),
    onSuccess: (outcome, _input, { keys }) => {
      if (outcome.status === "added") {
        const { roadmap } = outcome
        queryClient.removeQueries({ queryKey: keys.items(roadmap.id) })
        patchQueryData<readonly Roadmap[]>(
          queryClient,
          keys.list(),
          (roadmaps) => [
            ...roadmaps.filter(({ id }) => id !== roadmap.id),
            roadmap,
          ],
        )
      } else if (outcome.status === "choice-not-listed") {
        void queryClient.invalidateQueries({ queryKey: keys.families() })
        void queryClient.invalidateQueries({
          queryKey: keys.categories(),
        })
      }
    },
    onSettled: (outcome, _error, _input, scope) => {
      // Not awaited: the dialog's answer does not wait for the list.
      void (scope?.readBackOrHold ?? readBackOrHold)(
        { write: "added", reads: ["roadmaps"] },
        writeAnswer(outcome?.status, "added"),
      )
    },
  })
}

/** Whether a roadmap is being added. */
export function useAddingRoadmap(): boolean {
  return useIsMutating({ mutationKey: ADD_ROADMAP_KEY }) > 0
}
