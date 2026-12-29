import { Fragment, type ReactNode } from "react"

import {
  type ComparedField,
  comparedFieldKey,
} from "@/domain/roadmap/compared-fields"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Mark } from "@/domain/roadmap/marked-text"
import { useLanguage } from "@/i18n"

import { ContentText, ShownText } from "../components/content-text"
import { DetailList } from "../components/detail-list"
import { FieldName } from "../components/field-name"
import { useWritten } from "../hooks/use-content"
import { PART_SEPARATOR } from "../shown-content"
import { shortNamesOf } from "../sort-organisations"
import { Marked, MarkedWords } from "./marks"
import { useComparedFieldName } from "./use-compared-field-name"

/**
 * Fields under their names, whatever differs in each marked in its place. A name is
 * beside its words where there is room, and no line is over 80 characters (STY-278 S4):
 * prose of narrow letters, in English or Welsh, has at most 74 to a line of this width.
 */
export function ComparedFieldList({
  fields,
  of,
  renderValue,
}: {
  fields: readonly ComparedField[]
  of: "item" | "product"
  /** What is under a field's name, if not just its value. */
  renderValue?: (field: ComparedField) => ReactNode
}) {
  const nameOf = useComparedFieldName()
  if (fields.length === 0) return null
  return (
    <dl className="flex flex-col gap-2.5 text-body-xs">
      {fields.map((field) => (
        <div
          key={comparedFieldKey(field)}
          className="flex flex-col gap-x-4 gap-y-0.5 @lg:grid @lg:grid-cols-[10rem_minmax(0,26rem)]"
        >
          <dt className="font-bold">
            <FieldName field={field.field}>{nameOf(field, of)}</FieldName>
          </dt>
          <dd className="max-w-104 wrap-break-word whitespace-pre-line">
            {renderValue ? renderValue(field) : <ComparedValue field={field} />}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** What a field says, whatever differs marked. */
export function ComparedValue({ field }: { field: ComparedField }) {
  const language = useLanguage()
  const writtenIn = useWritten()
  switch (field.field) {
    case "details":
      return (
        <DetailList
          details={field.lines}
          textOf={({ mark, text }) => (
            <Marked mark={mark}>
              <ShownText content={writtenIn(text, field.language)} />
            </Marked>
          )}
        />
      )
    case "tags":
      return <MarkedNames {...field} />
    case "organisations": {
      const names = (organisations: typeof field.same) =>
        shortNamesOf(
          organisations,
          organisations.map(({ id }) => id),
          language,
        )
      return (
        <MarkedNames
          same={names(field.same)}
          removed={names(field.removed)}
          added={names(field.added)}
        />
      )
    }
    case "family":
    case "category": {
      const { changed, before, after } = field
      return changed ? (
        <MarkedNames
          same={[]}
          removed={before ? [before] : []}
          added={after ? [after] : []}
        />
      ) : (
        after && <ContentText value={after} />
      )
    }
    case "productLead":
      return <MarkedWords words={field.words} written={null} />
    default:
      return <MarkedWords words={field.words} written={field.language} />
  }
}

/** Names with commas between, each marked whole: what both have, then what differs. */
function MarkedNames(names: Record<Mark, readonly LocalisedText[]>) {
  return (["same", "removed", "added"] as const)
    .flatMap((mark) => names[mark].map((name) => ({ mark, name })))
    .map(({ mark, name }, at) => (
      // eslint-disable-next-line @eslint-react/no-array-index-key -- Two names may read alike, so only the place is an identity.
      <Fragment key={at}>
        {at > 0 && PART_SEPARATOR}
        <Marked mark={mark}>
          <ContentText value={name} />
        </Marked>
      </Fragment>
    ))
}
