import { RotateCwIcon } from "lucide-react"
import { type ReactNode, useId, useState } from "react"
import { Trans, useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import type { VersionChange } from "@/domain/roadmap/compare-versions"
import type { ComparedField } from "@/domain/roadmap/compared-fields"
import { useLanguage } from "@/i18n"
import { cn } from "@/lib/utils"

import { ContentText } from "../components/content-text"
import { HistoryButton } from "../history/history-button"
import type { HistorySubject, OpenHistory } from "../history/use-history-panel"
import { PART_SEPARATOR } from "../shown-content"
import { fieldsShown, turningItem } from "./before-and-after"
import { CARD_TITLE_CLASSES } from "./card-classes"
import { ChangeLabels, EditedLabel } from "./change-labels"
import { ComparedFieldList, ComparedValue } from "./compared-field-list"
import type { ComparedVersion } from "./compared-versions"
import { itemOf, type MarkedUpCard, type MarkedUpPage } from "./marked-up"
import { MarkedWords } from "./marks"
import type { ChangeJump } from "./use-change-jump"
import { useTurnOver } from "./use-turn-over"
import type { TurnedCards } from "./use-turned-cards"
import { fieldOn, type VersionSide, wordsOn } from "./version-side"

const OTHER = { older: "newer", newer: "older" } as const

/**
 * Each version's colour, as along the top of its sheet side by side. The older has it all
 * round, as nothing else says at a glance that a card is turned.
 */
const EDGE_CLASSES = {
  older: "border-snapshot-frame",
  newer: "border-t-primary",
} as const

/** What every card of one page takes. */
interface CardOnPage {
  versions: Readonly<Record<VersionSide, ComparedVersion>>
  turned: TurnedCards
  jump: ChangeJump
  onOpenHistory: OpenHistory
}

/** An item that differs, on a card that turns if both versions have it (STY-290 S4). */
export function TurningItemCard({
  card,
  ...onPage
}: CardOnPage & { card: MarkedUpCard }) {
  const { entry } = card
  const { sides, titles, fields } = turningItem(card, useLanguage())
  const { id, title } = itemOf(entry)
  return (
    <TurningCard
      {...onPage}
      as="article"
      change={entry}
      subject={{ kind: "item", id, title }}
      sides={sides}
      title={(side) => (
        <MarkedWords
          words={wordsOn(titles[side].words, side)}
          written={titles[side].language}
        />
      )}
      labels={(side) => (
        <ChangeLabels entry={entry} move={side === "older" ? "was" : "from"} />
      )}
      fields={fields}
    />
  )
}

/** The product details, where any differ (STY-290 S4). */
export function TurningProductDetails({
  entry,
  ...onPage
}: CardOnPage & { entry: MarkedUpPage["productDetails"]["entry"] }) {
  const { t } = useTranslation()
  return (
    <TurningCard
      {...onPage}
      as="section"
      change={entry}
      subject={{ kind: "product" }}
      sides={["newer", "older"]}
      title={() => t("roadmaps.productDetails.title")}
      labels={() => <EditedLabel />}
      fields={fieldsShown(entry.fields, useLanguage())}
    />
  )
}

/**
 * One card for both versions, turned over by its button or a press anywhere on it. It has
 * one of each control, so focus stays on the one pressed, and one row for each field; only
 * the words change, in the room the longer side's take, so nothing moves (STY-290 S4, S5).
 */
function TurningCard({
  as: Element,
  change,
  subject,
  sides,
  title,
  labels,
  fields,
  versions,
  turned,
  jump,
  onOpenHistory,
}: CardOnPage & {
  as: "article" | "section"
  change: VersionChange
  subject: HistorySubject
  sides: readonly [VersionSide, ...VersionSide[]]
  title: (side: VersionSide) => ReactNode
  labels: (side: VersionSide) => ReactNode
  fields: readonly ComparedField[]
}) {
  const { t } = useTranslation()
  const nameId = useId()
  // An item is under its horizon's or section's own heading.
  const Title = Element === "article" ? "h3" : "h2"
  const [first, second] = sides
  const isTurned = turned.isTurned(change)
  const up = isTurned && second ? second : first
  /** A card drawn afresh, in another layout, says nothing until it is turned again. */
  const [announces, setAnnounces] = useState(false)
  const { cardRef, turn, onCardClick } = useTurnOver(isTurned, () => {
    turned.turn(change)
    setAnnounces(true)
  })
  const target = jump.targetProps(change)
  const faces = { of: sides, up }
  return (
    // It stays still as the card in it turns, since the reader's place is measured by it.
    <Element
      aria-labelledby={nameId}
      {...target}
      className={cn(second && "cursor-pointer", target.className)}
      onClick={second && onCardClick}
    >
      <div
        ref={cardRef}
        className={cn(
          "flex flex-col gap-3 border border-t-3 bg-card px-4 pb-4 text-card-foreground shadow-card-bar",
          EDGE_CLASSES[up],
        )}
      >
        <div className="-mx-4 flex items-start gap-1.5 border-b py-2 pr-2 pl-4 text-body-xs">
          <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
            <Faces {...faces}>
              {(side) => (
                <p>
                  <strong
                    className={cn(
                      "block",
                      side === "older" && "text-snapshot-frame",
                    )}
                  >
                    {t(`roadmaps.comparison.sides.${side}`)}
                  </strong>
                  <span className="text-muted-foreground tabular-nums">
                    {versions[side].savedDay}
                  </span>
                </p>
              )}
            </Faces>
            {second ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={turn}
              >
                <RotateCwIcon data-icon="inline-start" aria-hidden="true" />
                <Faces {...faces} as="span">
                  {(side) =>
                    t(`roadmaps.comparison.turning.show.${OTHER[side]}`)
                  }
                </Faces>{" "}
                <span className="sr-only">
                  {subject.kind === "item" ? (
                    <Trans
                      i18nKey="roadmaps.comparison.turning.of.item"
                      components={{
                        item: <ContentText value={subject.title} />,
                      }}
                    />
                  ) : (
                    t("roadmaps.comparison.turning.of.product")
                  )}
                </span>
              </Button>
            ) : (
              <p className="py-1.5 text-muted-foreground">
                {t("roadmaps.comparison.turning.onlyHere")}
              </p>
            )}
          </div>
          <HistoryButton subject={subject} onOpen={onOpenHistory} />
        </div>
        <Faces {...faces}>
          {(side) => (
            <Title
              id={side === up ? nameId : undefined}
              className={CARD_TITLE_CLASSES}
            >
              {title(side)}
            </Title>
          )}
        </Faces>
        <Faces {...faces}>
          {(side) => (
            <div className="flex flex-wrap gap-1.5">{labels(side)}</div>
          )}
        </Faces>
        <ComparedFieldList
          fields={fields}
          of={subject.kind}
          renderValue={(field) => (
            <Faces {...faces}>
              {(side) => {
                const own = fieldOn(field, side)
                return own ? (
                  <ComparedValue field={own} />
                ) : (
                  <span className="text-muted-foreground">
                    {t("roadmaps.comparison.turning.notFilledIn")}
                  </span>
                )
              }}
            </Faces>
          )}
        />
        {second && (
          <p role="status" className="sr-only">
            {announces && (
              <>
                {t(`roadmaps.comparison.sides.${up}`)}
                {PART_SEPARATOR}
                {versions[up].savedDay}
              </>
            )}
          </p>
        )}
      </div>
    </Element>
  )
}

/**
 * One part of a card as each of its sides has it, in the same place and the room the
 * larger takes. The side facing away can't be seen, reached or read out (STY-290 S5).
 */
function Faces({
  of,
  up,
  as: Element = "div",
  children,
}: {
  of: readonly VersionSide[]
  up: VersionSide
  as?: "div" | "span"
  children: (side: VersionSide) => ReactNode
}) {
  return (
    <Element className="grid grid-cols-1">
      {of.map((side) => (
        <Element
          key={side}
          aria-hidden={side !== up}
          className={cn("col-start-1 row-start-1", side !== up && "invisible")}
        >
          {children(side)}
        </Element>
      ))}
    </Element>
  )
}
