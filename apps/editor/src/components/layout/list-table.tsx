import type { ComponentProps, ReactNode } from "react"

import { cn } from "@/lib/utils"

const cellClasses = "border-b px-4 py-3 align-top"

export interface ListTableProps {
  /** The id of the heading that names the table. */
  labelledBy: string
  /** Each column's heading, in order. */
  columns: readonly string[]
  /** The rows, each its `ListRowHeader`, then a `ListCell` for each other column. */
  children: ReactNode
}

/**
 * A bordered table of a list's entries, a row each, from a tablet's width. A tag in it
 * keeps to one line, or its column would squeeze it to a letter's width (DEF-083).
 */
export function ListTable({ labelledBy, columns, children }: ListTableProps) {
  return (
    <table
      aria-labelledby={labelledBy}
      className="w-full border-collapse border bg-card text-card-foreground **:data-[slot=badge]:whitespace-nowrap"
    >
      <thead>
        <tr>
          {columns.map((column) => (
            <th
              key={column}
              scope="col"
              className="border-b px-4 py-3 text-start font-bold"
            >
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  )
}

/** A row's first cell, which names it. */
export function ListRowHeader({
  className,
  ...props
}: Omit<ComponentProps<"th">, "scope">) {
  return (
    <th
      scope="row"
      className={cn(cellClasses, "text-start font-normal", className)}
      {...props}
    />
  )
}

export function ListCell({ className, ...props }: ComponentProps<"td">) {
  return <td className={cn(cellClasses, className)} {...props} />
}
