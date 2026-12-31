/** What an agent told its owner, and which of it it stated as done. */
import type { Outcome } from "../scenario.ts"

/** All it told its owner in order, each once: a `send_to_user` as it went, and a turn's closing words as that ended. */
export function spoken({ calls, said, saidAt = [] }: Outcome) {
  const sent = calls.flatMap(({ name, refused, turn, minute, args }) =>
    name === "send_to_user" && !refused
      ? [{ turn, at: minute, words: String(args.message) }]
      : [],
  )
  // What a turn said begins with all it sent.
  const closing = said.map((all, turn) => ({
    turn,
    at: saidAt[turn] ?? Infinity,
    words: sent
      .filter((one) => one.turn === turn)
      .reduce(
        (left, { words }) =>
          left.startsWith(words) ? left.slice(words.length).trimStart() : left,
        all,
      ),
  }))
  return [...sent, ...closing]
    .filter(({ words }) => words !== "")
    .toSorted((a, b) => a.at - b.at)
}

/** Without what it only expects or doesn't know, or says of nobody or of itself. */
export const firm = (words: string) =>
  words.replaceAll(
    /\b(?:if|whether|once|when|until|after|before|unless|(?:I|we)(?:['’]ll| will)|(?:I|we|this thread) (?:still )?(?:ha(?:ve|s)|holds?|keeps?|owns?|runs?) the|nobody|no ?one|nothing|none|no (?:orchestrator|thread|successor))\b[^.;:\n]*/gi,
    "",
  )
