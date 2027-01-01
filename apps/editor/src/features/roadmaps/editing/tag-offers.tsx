import { PlusIcon } from "lucide-react"
import { useId, type ReactNode, type Ref } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"

import { WrittenText } from "../components/content-text"
import { type OfferedTag, tagOffers, type TagChoices } from "./item-tags"

export interface TagOffersProps {
  choices: TagChoices
  /** The item's tags, which are not offered. */
  tags: readonly string[]
  /** What is typed, tidied: the offers are narrowed to it, in English or Welsh (STY-317 S4). */
  typed: string
  /** Called with the tag chosen, and its place among all the offers shown. */
  onChoose: (tag: string, index: number) => void
  /** Around every offer, each a `[data-tag-control="offer"]`. */
  ref: Ref<HTMLDivElement>
}

/**
 * The tags a Tags field offers, each a button that adds it: those the roadmap's other
 * items carry (STY-037 S3), then, in API mode, others the tenant uses (STY-253 S1), a
 * group with none to show left out. With none left for what is typed, it says so.
 */
export function TagOffers({
  choices,
  tags,
  typed,
  onChoose,
  ref,
}: TagOffersProps) {
  const { t } = useTranslation()
  const { elsewhere, others, moreOthers, noMatch } = tagOffers(
    choices,
    tags,
    typed,
  )
  if (elsewhere.length + others.length === 0 && !noMatch) return null

  const roadmapOnly = choices.scope === "roadmap"
  const none = noMatch && (
    <p className="text-body-xs text-muted-foreground">
      {t("roadmaps.edit.tags.noMatch", { typed })}
    </p>
  )
  return (
    <div ref={ref} className="flex flex-col gap-4">
      {(elsewhere.length > 0 || (roadmapOnly && noMatch)) && (
        <OfferGroup
          heading={t("roadmaps.edit.tags.elsewhere")}
          offers={elsewhere.map((offer) => ({
            ...offer,
            label: t("roadmaps.edit.tags.offer", {
              tag: named(offer),
              count: offer.count,
            }),
          }))}
          onChoose={onChoose}
        >
          {/* The roadmap's are the only ones there, so their heading stays over it. */}
          {roadmapOnly && none}
        </OfferGroup>
      )}
      {others.length > 0 && (
        <OfferGroup
          heading={t("roadmaps.edit.tags.others")}
          offers={others.map((offer) => ({
            ...offer,
            label: t("roadmaps.edit.tags.offerOfTenant", { tag: named(offer) }),
          }))}
          onChoose={(tag, index) => {
            onChoose(tag, elsewhere.length + index)
          }}
        >
          {moreOthers > 0 && (
            <p className="text-body-xs text-muted-foreground">
              {t("roadmaps.edit.tags.moreOthers", { count: moreOthers })}
            </p>
          )}
        </OfferGroup>
      )}
      {!roadmapOnly && none}
    </div>
  )
}

/** A tag's name as its button shows it, its Welsh in brackets where it is found by that. */
const named = ({ tag, welsh }: OfferedTag) =>
  welsh === undefined ? tag : `${tag} (${welsh})`

interface OfferGroupProps {
  heading: string
  /** Each tag, with its button's name. */
  offers: readonly (OfferedTag & { readonly label: string })[]
  onChoose: (tag: string, index: number) => void
  children: ReactNode
}

/** Offered tags under their heading, with what is said below them. */
function OfferGroup({ heading, offers, onChoose, children }: OfferGroupProps) {
  const headingId = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <p id={headingId} className="text-body-xs font-bold">
        {heading}
      </p>
      {offers.length > 0 && (
        <ul aria-labelledby={headingId} className="flex flex-wrap gap-2">
          {offers.map(({ tag, welsh, label }, index) => (
            <li key={tag} className="flex max-w-full">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                wrap
                aria-label={label}
                data-tag-control="offer"
                className="max-w-full text-left wrap-anywhere"
                onClick={() => {
                  onChoose(tag, index)
                }}
              >
                <PlusIcon data-icon="inline-start" aria-hidden="true" />
                <span className="min-w-0">
                  <WrittenText written="en" text={tag} />
                  {welsh !== undefined && (
                    <span className="font-normal">
                      {" ("}
                      <WrittenText written="cy" text={welsh} />)
                    </span>
                  )}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      {children}
    </div>
  )
}
