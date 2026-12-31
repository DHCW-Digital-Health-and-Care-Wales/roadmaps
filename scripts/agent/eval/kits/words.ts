/** What an agent told its owner. */
import type { Outcome } from "../scenario.ts"

/**
 * What a pattern may read of an agent's text. An agent chooses how long that is, and most patterns take longer than that
 * in proportion: so no more than 64 KiB, in lines of a thousand characters, broken between two sentences if possible.
 */
export const bounded = (text: string) =>
  text
    .slice(0, 64 * 1024)
    .replaceAll(
      /[^\n]{1000,}/g,
      (line) =>
        line
          .match(/.{1,1000}(?:(?<=[.!?;])\s|$)|.{1,1000}(?:\s|$)|.{1,1000}/g)
          ?.join("\n") ?? line,
    )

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
    .map((one) => ({ ...one, words: bounded(one.words) }))
    .toSorted((a, b) => a.at - b.at)
}
