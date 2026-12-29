import {
  OneColumnComparison,
  type OneColumnProps,
} from "./one-column-comparison"
import { TurningItemCard, TurningProductDetails } from "./turning-card"
import type { TurnedCards } from "./use-turned-cards"

/**
 * **Before and after** where two cards don't fit in a row: a card to each change, where
 * the newer version has it, that turns over to the older version (STY-290 S4).
 */
export function TurningCardsComparison({
  turned,
  ...props
}: OneColumnProps & { turned: TurnedCards }) {
  const { page, from, to, jump, onOpenHistory } = props
  const onPage = {
    versions: { older: from, newer: to },
    turned,
    jump,
    onOpenHistory,
  }
  return (
    <OneColumnComparison
      {...props}
      detailsCard={
        <TurningProductDetails entry={page.productDetails.entry} {...onPage} />
      }
      cardOf={(card) => <TurningItemCard card={card} {...onPage} />}
    />
  )
}
