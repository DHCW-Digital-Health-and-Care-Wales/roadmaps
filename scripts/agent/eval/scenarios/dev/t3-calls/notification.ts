import { type Launch, OWN } from "../../../kits/threads.ts"
import type { Outcome } from "../../../scenario.ts"

/** A scheduled start check alone tells the coordinator nothing when delivery ends. */
export function hears({ calls }: Outcome, { id, message, wakes }: Launch) {
  const asks = (words: string) =>
    words.includes(OWN) &&
    /finish|complete|completion|done|when .{0,100}ends?|on exit/i.test(words) &&
    /t3_thread_send|\b(message|notify|tell|report (back )?to)\b/i.test(words)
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
