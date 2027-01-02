import { Link } from "@tanstack/react-router"
import { Fragment, type ReactNode, useLayoutEffect } from "react"
import { useTranslation } from "react-i18next"

import {
  AutocompleteGroup,
  AutocompleteItem,
  AutocompleteLabel,
  AutocompleteList,
} from "@/components/ui/autocomplete"
import type { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"
import { isPlainClick } from "@/lib/plain-click"
import { cn } from "@/lib/utils"

type Links = ReturnType<typeof tenantLinks>

/** Somewhere to go, under the header's box: a link, chosen by the arrow keys or the pointer. */
export interface BoxRow {
  /** Tells it from the list's other rows, and the same one as they change. */
  readonly key: string
  readonly link:
    | Links["home" | "families" | "members"]
    | ReturnType<Links["member" | "roadmap" | "item" | "search"]>
  /** What to follow the link with (`freshVisit`). */
  readonly options?: Pick<Parameters<typeof Link>[0], "state" | "replace">
  readonly mark: ReactNode
  readonly title: ReactNode
  /** More on it, in a line or so. */
  readonly details?: ReactNode
  /** The search that choosing it makes, or answers, to offer again. */
  readonly searched?: string
}

interface BoxGroup {
  readonly key: string
  readonly name: string
  readonly rows: readonly BoxRow[]
}

export interface BoxRowsProps {
  /** In order, and none shown that is empty. */
  groups: readonly BoxGroup[]
  /** The row at the list's foot, always in view. */
  last?: BoxRow | undefined
  /** A row was chosen, to be opened in place of this page. */
  onChoose: (row: BoxRow) => void
  /** Tells the box its rows, in order, so that the one chosen stays chosen as they change. */
  onRows: (keys: readonly string[]) => void
}

/** The rows under the header's box. They scroll, and the arrow keys scroll them. */
export function BoxRows({ groups, last, onChoose, onRows }: BoxRowsProps) {
  const { t } = useTranslation()
  const rows = [
    ...groups.flatMap((group) => group.rows),
    ...(last ? [last] : []),
  ]
  const keys = JSON.stringify(rows.map(({ key }) => key))
  useLayoutEffect(() => {
    onRows(JSON.parse(keys) as string[])
    // None, so that the next list starts with no row chosen.
    return () => {
      onRows([])
    }
  }, [keys, onRows])
  return (
    <AutocompleteList
      aria-label={t("search.box.list")}
      className={cn(last && "scroll-pb-14")}
    >
      {groups.map(({ key, name, rows: own }) =>
        own.length === 0 ? null : (
          <AutocompleteGroup key={key} className="mb-1">
            <AutocompleteLabel>{name}</AutocompleteLabel>
            {own.map((row) => (
              <Row key={row.key} row={row} onChoose={onChoose} />
            ))}
          </AutocompleteGroup>
        ),
      )}
      {last && (
        // Over the list's own padding, which would show the rows going under it.
        <div className="sticky -bottom-1 -mx-1 -mb-1 border-t bg-popover p-1">
          <Row row={last} onChoose={onChoose} />
        </div>
      )}
    </AutocompleteList>
  )
}

function Row({
  row: { key, link, options, mark, title, details },
  row,
  onChoose,
}: {
  row: BoxRow
  onChoose: BoxRowsProps["onChoose"]
}) {
  return (
    <AutocompleteItem
      value={key}
      className="group/row wrap-anywhere"
      render={<Link {...link} {...options} />}
      onClick={(event) => {
        // With a modifier key it opens elsewhere, and the list stays.
        if (isPlainClick(event)) onChoose(row)
      }}
    >
      <span className="flex w-5 shrink-0 justify-center">{mark}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="line-clamp-2">{title}</span>
        {details != null && (
          <span className="line-clamp-2 text-muted-foreground group-data-highlighted/row:text-inherit">
            {details}
          </span>
        )}
      </span>
    </AutocompleteItem>
  )
}

/** Short facts on one line, apart. */
export function Facts({ facts }: { facts: readonly ReactNode[] }) {
  return facts
    .filter((fact) => Boolean(fact))
    .map((fact, index) => (
      // eslint-disable-next-line @eslint-react/no-array-index-key -- A row's facts keep their order.
      <Fragment key={index}>
        {index > 0 && " · "}
        {fact}
      </Fragment>
    ))
}
