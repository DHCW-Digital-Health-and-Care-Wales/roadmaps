import { ArrowRightIcon, MinusIcon } from "lucide-react"
import { type ReactNode, useId } from "react"
import { useTranslation } from "react-i18next"

import type { ChangedItem } from "@/domain/roadmap/compare-versions"
import type { ComparedField } from "@/domain/roadmap/compared-fields"
import { useLanguage } from "@/i18n"
import { cn } from "@/lib/utils"

import { CardTopRow } from "../components/card-top-row"
import { HistoryButton } from "../history/history-button"
import type { OpenHistory } from "../history/use-history-panel"
import { fieldsOn, fieldsShown, itemOn } from "./before-and-after"
import { CARD_LOOK_CLASSES, CARD_TITLE_CLASSES } from "./card-classes"
import { ChangeLabels, EditedLabel, type MoveTold } from "./change-labels"
import { ComparedFieldList } from "./compared-field-list"
import { itemOf, type MarkedUpCard, type MarkedUpPage } from "./marked-up"
import { MarkedWords } from "./marks"
import type { ChangeJump } from "./use-change-jump"
import type { VersionSide } from "./version-side"

/**
 * Two cards to a row, in step: titles, then labels, then fields start level on both. No
 * `@container` holds it, so each field's name is over its words: half a row has no room
 * for them side by side.
 */
const ROW_CLASSES =
  "grid grid-cols-2 grid-rows-[auto_auto_1fr] gap-x-13 gap-y-3"

const SIDE_CLASSES =
  "row-span-3 grid min-w-0 grid-cols-1 grid-rows-subgrid border p-4"

/**
 * An item that differs, where the newer version has it, or where it was if it was removed:
 * its older words beside its newer ones, with **History** once (STY-280 S2, S8).
 */
export function ItemRow({
  card: { entry, title, fields },
  jump,
  onOpenHistory,
}: {
  card: MarkedUpCard
  jump: ChangeJump
  onOpenHistory: OpenHistory
}) {
  const language = useLanguage()
  const nameId = useId()
  const target = jump.targetProps(entry)
  const { id, title: name } = itemOf(entry)
  const head = {
    nameId,
    corner: (
      <HistoryButton
        subject={{ kind: "item", id, title: name }}
        onOpen={onOpenHistory}
      />
    ),
  }
  const row = (sides: ReactNode) => (
    <article
      aria-labelledby={nameId}
      {...target}
      className={cn(ROW_CLASSES, target.className)}
    >
      {sides}
    </article>
  )
  switch (entry.kind) {
    case "added":
      return row(
        <>
          <Missing side="older" />
          <SideCard
            side="newer"
            look="here"
            entry={entry}
            title={title}
            fields={fields}
            head={head}
          />
        </>,
      )
    case "removed":
      return row(
        <>
          <SideCard
            side="older"
            look="gone"
            entry={entry}
            title={title}
            fields={fields}
            head={head}
          />
          <Missing side="newer" />
        </>,
      )
    case "changed":
      return row(
        <>
          <SideCard
            side="older"
            look={entry.moved ? "gone" : "here"}
            entry={entry}
            move="was"
            {...itemOn(entry, "older", language)}
          />
          <SideCard
            side="newer"
            look="here"
            entry={entry}
            {...itemOn(entry, "newer", language)}
            head={head}
          />
        </>,
      )
  }
}

/** A moved item where the older version has it, beside a note of where it went (S2). */
export function MovedAwayRow({ entry }: { entry: ChangedItem }) {
  const { t } = useTranslation()
  const language = useLanguage()
  return (
    <div className={ROW_CLASSES}>
      <SideCard
        side="older"
        look="here"
        entry={entry}
        move="to"
        {...itemOn(entry, "older", language)}
      />
      <SideNote side="newer" icon={<ArrowRightIcon aria-hidden="true" />}>
        {t("roadmaps.comparison.sides.movedTo", {
          placement: t(`roadmaps.items.placements.${entry.after.placement}`),
        })}
      </SideNote>
    </div>
  )
}

/** The product details, where any differ (S2, S8). */
export function ProductDetailsRow({
  entry,
  jump,
  onOpenHistory,
}: {
  entry: MarkedUpPage["productDetails"]["entry"]
  jump: ChangeJump
  onOpenHistory: OpenHistory
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const nameId = useId()
  const target = jump.targetProps(entry)
  const title = t("roadmaps.productDetails.title")
  const shown = fieldsShown(entry.fields, language)
  const rest = (side: VersionSide) => (
    <>
      <div>
        <EditedLabel />
      </div>
      <ComparedFieldList fields={fieldsOn(shown, side)} of="product" />
    </>
  )
  return (
    <section
      aria-labelledby={nameId}
      {...target}
      className={cn(ROW_CLASSES, target.className)}
    >
      <Side side="older" look="here">
        <p className={CARD_TITLE_CLASSES}>{title}</p>
        {rest("older")}
      </Side>
      <Side side="newer" look="here">
        <CardTopRow
          corner={
            <HistoryButton
              subject={{ kind: "product" }}
              onOpen={onOpenHistory}
            />
          }
        >
          <h2 id={nameId} className={CARD_TITLE_CLASSES}>
            {title}
          </h2>
        </CardTopRow>
        {rest("newer")}
      </Side>
    </section>
  )
}

/** One version's half of a row, which a screen reader names by that version. */
function Side({
  side,
  look,
  children,
}: {
  side: VersionSide
  look: keyof typeof CARD_LOOK_CLASSES
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div
      role="group"
      aria-label={t(`roadmaps.comparison.sides.${side}`)}
      className={cn(SIDE_CLASSES, CARD_LOOK_CLASSES[look])}
    >
      {children}
    </div>
  )
}

/** An item as one version has it. */
function SideCard({
  side,
  look,
  entry,
  move = "from",
  title,
  fields,
  head,
}: {
  side: VersionSide
  look: keyof typeof CARD_LOOK_CLASSES
  entry: MarkedUpCard["entry"]
  move?: MoveTold
  title: Pick<MarkedUpCard["title"], "words" | "language">
  fields: readonly ComparedField[]
  /** On the one card of a row whose title heads it: the heading's id, and **History**. */
  head?: { readonly nameId: string; readonly corner: ReactNode }
}) {
  const Title = head ? "h3" : "p"
  return (
    <Side side={side} look={look}>
      <CardTopRow corner={head?.corner}>
        <Title id={head?.nameId} className={CARD_TITLE_CLASSES}>
          <MarkedWords words={title.words} written={title.language} />
        </Title>
      </CardTopRow>
      <div className="flex flex-wrap content-start gap-1.5">
        <ChangeLabels entry={entry} move={move} />
      </div>
      <ComparedFieldList fields={fields} of="item" />
    </Side>
  )
}

/** Says that a version doesn't have an item. */
function Missing({ side }: { side: VersionSide }) {
  const { t } = useTranslation()
  return (
    <SideNote side={side} icon={<MinusIcon aria-hidden="true" />}>
      {t("roadmaps.comparison.sides.missing")}
    </SideNote>
  )
}

/** In place of an item one version doesn't have here, what became of it. */
function SideNote({
  side,
  icon,
  children,
}: {
  side: VersionSide
  icon: ReactNode
  children: ReactNode
}) {
  return (
    <Side side={side} look="gone">
      <p className="flex items-center gap-1.5 text-body-xs font-bold [&>svg]:size-3.5 [&>svg]:shrink-0">
        {icon}
        {children}
      </p>
    </Side>
  )
}
