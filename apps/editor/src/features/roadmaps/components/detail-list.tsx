import type { ReactNode } from "react"

import type { DetailLine } from "@/domain/roadmap/item-details"

import { nestItemDetails, type NestedItemDetail } from "../nest-item-details"
import type { ShownDetail } from "../shown-content"

export interface DetailListProps<Detail extends DetailLine = ShownDetail> {
  details: readonly Detail[]
  /**
   * A class for the text of the detail at this place in the order it is drawn, the
   * nested ones after the one above them: how a card cuts one (STY-066).
   */
  textClass?: ((index: number) => string | undefined) | undefined
  /** What to show for a detail, where that is more than its text. */
  textOf?: ((detail: Detail) => ReactNode) | undefined
}

/**
 * Details as the nested list a card shows: each under the last one shallower than it.
 * The card, the shut Details field and the conflict review share it, so a list reads
 * the same wherever it is shown (STY-039 S15, S17). Each detail's text is a block of its
 * own, so a card can measure the lines it takes, and a list of n lines is n lines tall.
 */
export function DetailList<
  Detail extends DetailLine & Pick<ShownDetail, "lang">,
>({ details, textClass, textOf }: DetailListProps<Detail>) {
  return (
    <DetailNodes
      nodes={nestItemDetails(details)}
      start={0}
      textClass={textClass}
      textOf={textOf}
    />
  )
}

/** How many details a node holds, itself and those nested in it. */
function countDetails(node: NestedItemDetail<unknown>): number {
  return 1 + node.children.reduce((sum, child) => sum + countDetails(child), 0)
}

function DetailNodes<Detail extends DetailLine & Pick<ShownDetail, "lang">>({
  nodes,
  start,
  textClass,
  textOf,
}: Pick<DetailListProps<Detail>, "textClass" | "textOf"> & {
  nodes: readonly NestedItemDetail<Detail>[]
  /** The place in the order drawn of the first of `nodes`. */
  start: number
}) {
  // Each node's place: after the details of those before it.
  const places = nodes.map(
    (_, at) =>
      start +
      nodes.slice(0, at).reduce((sum, before) => sum + countDetails(before), 0),
  )
  return (
    <ul className="list-disc pl-5">
      {nodes.map((node, at) => {
        const own = places[at] ?? start
        return (
          // Details have no identity; their order is fixed for a render.
          <li key={own}>
            <div
              data-detail=""
              lang={node.detail.lang}
              className={textClass?.(own)}
            >
              {textOf ? textOf(node.detail) : node.detail.text}
            </div>
            {node.children.length > 0 && (
              <DetailNodes
                nodes={node.children}
                start={own + 1}
                textClass={textClass}
                textOf={textOf}
              />
            )}
          </li>
        )
      })}
    </ul>
  )
}
