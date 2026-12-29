import { MarkedUpItemCard, MarkedUpProductDetails } from "./marked-up-card"
import {
  OneColumnComparison,
  type OneColumnProps,
} from "./one-column-comparison"

/**
 * **Marked up**: the roadmap once, with changed words marked where they sit
 * (STY-278 S3 to S5).
 */
export function MarkedUpComparison(props: OneColumnProps) {
  const { page, panels, jump, onOpenHistory } = props
  const shared = { panels, jump, onOpenHistory }
  return (
    <OneColumnComparison
      {...props}
      detailsCard={
        <MarkedUpProductDetails
          productDetails={page.productDetails}
          {...shared}
        />
      }
      cardOf={(card) => <MarkedUpItemCard card={card} {...shared} />}
    />
  )
}
