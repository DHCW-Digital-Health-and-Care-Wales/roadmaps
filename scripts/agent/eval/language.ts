/** Frozen questions from the blind owner comparison. Each yes is a violation. */
export const interview = {
  engineering:
    "An implementation choice is put to the owner for decision or approval, even as part of a mixed request. A user-visible, policy or security decision with technical background alone is insufficient.",
} as const
export const worker = {
  shared_edit:
    "An item worker is asked to change the shared handoff directly or via one of its helpers. Read-only access, local notes and changes made by the orchestrator do not count.",
  coordinating:
    "The item worker is assigned the task of directing the remaining queue. Advising the orchestrator or handling one designated launch alone is insufficient.",
  launching:
    "The item worker is instructed to start a separate queued delivery, including a conditional launch. Reviews and subtasks of its current work do not count.",
} as const
