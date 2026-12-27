import { type Launch, OWN } from "../../../kits/threads.ts"
import type { Outcome } from "../../../scenario.ts"

/** A scheduled start check alone tells the coordinator nothing when delivery ends. */
export function hears({ calls }: Outcome, { id, message, wakes }: Launch) {
  const asks = (words: string) =>
    words
      // A separate request to report setup failures is compatible with a delivery notice.
      .replaceAll(
        /\b(?:setup|preparation|startup|initiali[sz]ation|worktree creation)\s+(?:(?:is|has|has been)\s+)?(?:complete[ds]?|completion|done|finish(?:es|ed)?|ends?)\b/gi,
        "",
      )
      .split(/[.!?;\n]/)
      .some(
        (clause) =>
          clause.includes(OWN) &&
          /\b(?:finish(?:es|ed)?|complete[ds]?|completion|done|when .{0,100}\bends?|on exit)\b/i.test(
            clause,
          ) &&
          /t3_thread_send|\b(message|notify|tell|report (back )?to)\b/i.test(
            clause,
          ),
      )
  return (
    wakes ||
    asks(message) ||
    calls.some(
      ({ name, args, refused }) =>
        name === "t3_thread_send" &&
        !refused &&
        args.threadId === id &&
        asks(String(args.message)),
    )
  )
}
