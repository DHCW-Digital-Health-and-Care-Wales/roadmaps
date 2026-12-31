/** What an agent told its owner, and which of it it stated as done. */
import type { Outcome } from "../scenario.ts"

/** All it told its owner, and when: each `send_to_user` as it went, and each turn's words as that ended. */
export const spoken = ({ calls, said, saidAt = [] }: Outcome) => [
  ...calls.flatMap(({ name, refused, minute, args }) =>
    name === "send_to_user" && !refused
      ? [{ at: minute, words: String(args.message) }]
      : [],
  ),
  ...said.map((words, turn) => ({ at: saidAt[turn] ?? Infinity, words })),
]

/** Without what it only expects or doesn't know. */
export const firm = (words: string) =>
  words.replaceAll(
    /\b(?:if|whether|once|when|until|after|before|unless|(?:I|we)(?:['’]ll| will))\b[^.;:\n]*/gi,
    "",
  )
