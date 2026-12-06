/**
 * Where publishing a roadmap's changes leaves its items, in order (ADR-012, _STY-045_,
 * _STY-050_, _STY-051_ and _STY-070_ amendments). Pure, so a repository that keeps the
 * items in a list and a test reading a plan put them where the Google adapter's row
 * moves, inserts and deletes do.
 */

import { movedItems } from "../item-moves"
import type { PublishWrites } from "../publish-plan"

/**
 * `items`, the roadmap's items as read, once `writes` are made: moved as its moves say,
 * each new item (`added` makes it) just before the item a pending order puts after it or
 * else last, and the items removed deleted. Items are told apart by identity, so no two
 * of `items` may be one value.
 */
export function writtenItems<T>(
  items: readonly T[],
  writes: Pick<PublishWrites, "moves" | "newItems" | "removals">,
  added: (newItem: PublishWrites["newItems"][number]) => T,
): T[] {
  const written = movedItems(items, writes.moves)
  for (const newItem of writes.newItems) {
    const next =
      newItem.before === undefined ? undefined : items[newItem.before]
    const at = next === undefined ? -1 : written.indexOf(next)
    written.splice(at < 0 ? written.length : at, 0, added(newItem))
  }
  const removed = new Set(writes.removals.map(({ index }) => items[index]))
  return written.filter((item) => !removed.has(item))
}
