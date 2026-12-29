import { type ReactElement, type ReactNode, useId, useState } from "react"
import { Trans, useTranslation } from "react-i18next"

import { DisclosureTrigger } from "@/components/layout/disclosure-trigger"
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible"
import type {
  VersionChange,
  VersionComparison,
} from "@/domain/roadmap/compare-versions"

import { ContentText } from "../components/content-text"
import { usePageHref } from "../navigation/use-page-href"
import { jumpTargetName } from "../placement-navigation/jump-targets"
import { type Briefing, briefingOf } from "./briefing"
import { briefingLine } from "./briefing-line"
import { EditedFields } from "./edited-fields"
import type { ChangeJump } from "./use-change-jump"

type GoTo = ChangeJump["goTo"]

/**
 * The briefing, on a note clipped across the paper: how much changed in a line, and on
 * request every change by name, each name going to its change (STY-279).
 */
export function CoverNote({
  comparison,
  showRemovals,
  goTo,
}: {
  showRemovals?: boolean
  comparison: VersionComparison
  goTo: GoTo
}) {
  const { t } = useTranslation()
  const headingId = useId()
  const [open, setOpen] = useState(false)
  const briefing = briefingOf(comparison)
  return (
    <section
      aria-labelledby={headingId}
      className="@container relative -mx-5 border border-snapshot-frame bg-muted px-5 pt-2 pb-3 shadow-popup sm:-mx-8.25 sm:px-8.25"
    >
      <Paperclip />
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className="flex flex-wrap items-center justify-between gap-x-6">
          <h2
            id={headingId}
            className="text-body font-bold text-snapshot-frame"
          >
            {t("roadmaps.comparison.briefing.title")}
          </h2>
          <div className="text-body-xs">
            <DisclosureTrigger open={open}>
              {t(`roadmaps.comparison.briefing.${open ? "hide" : "show"}`)}
            </DisclosureTrigger>
          </div>
        </div>
        <p className="max-w-120">{briefingLine(briefing, t)}</p>
        {showRemovals &&
          !open &&
          briefing.removed.map(({ item }) => (
            <p key={item.id} className="max-w-120 wrap-anywhere">
              <Trans
                i18nKey="roadmaps.review.removed"
                values={{ place: jumpTargetName(item.placement, t) }}
                components={{
                  name: (
                    <strong>
                      <ContentText value={item.title} />
                    </strong>
                  ),
                }}
              />
            </p>
          ))}
        <CollapsibleContent>
          <FullBriefing briefing={briefing} goTo={goTo} />
        </CollapsibleContent>
      </Collapsible>
    </section>
  )
}

function Paperclip() {
  return (
    <svg
      viewBox="0 0 20 44"
      aria-hidden="true"
      className="absolute -top-3.25 left-0.75 h-9 w-3.5 text-muted-foreground sm:-top-4 sm:left-2 sm:h-11 sm:w-4.5"
    >
      <path
        d="M5 13v19a5 5 0 0 0 10 0V9a4 4 0 0 0-8 0v21a2.5 2.5 0 0 0 5 0V13"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** Every change, under what happened to it (S2). */
function FullBriefing({
  briefing: {
    moved,
    orders,
    added,
    removed,
    edited,
    productDetails,
    sameItems,
  },
  goTo,
}: {
  briefing: Briefing
  goTo: GoTo
}) {
  const { t } = useTranslation()
  return (
    <div className="mt-2 flex flex-col gap-3.5 border-t border-input pt-3 pb-1">
      <div className="flex flex-col gap-4 @2xl:flex-row @2xl:gap-0 @2xl:divide-x @2xl:divide-input">
        {moved.length + orders.length > 0 && (
          <Group title={t("roadmaps.comparison.briefing.groups.moved")}>
            {moved.map((change) => (
              <Entry
                key={change.after.id}
                change={change}
                goTo={goTo}
                name={<ContentText value={change.after.title} />}
                says="moved"
                from={jumpTargetName(change.before.placement, t)}
                to={jumpTargetName(change.after.placement, t)}
              />
            ))}
            {orders.map((change) => (
              <Entry
                key={change.placement}
                change={change}
                goTo={goTo}
                name={jumpTargetName(change.placement, t)}
                says="order"
              />
            ))}
          </Group>
        )}
        {added.length + removed.length > 0 && (
          <Group
            title={t("roadmaps.comparison.briefing.groups.addedOrRemoved")}
          >
            {[...added, ...removed].map((change) => (
              <Entry
                key={change.item.id}
                change={change}
                goTo={goTo}
                name={<ContentText value={change.item.title} />}
                says={change.kind}
                place={jumpTargetName(change.item.placement, t)}
              />
            ))}
          </Group>
        )}
        {(edited.length > 0 || productDetails) && (
          <Group title={t("roadmaps.comparison.briefing.groups.edited")}>
            {edited.map((change) => (
              <Entry
                key={change.after.id}
                change={change}
                goTo={goTo}
                name={<ContentText value={change.after.title} />}
                says="edited"
                fields={<EditedFields fields={change.fields} of="item" />}
              />
            ))}
            {productDetails && (
              <Entry
                change={productDetails}
                goTo={goTo}
                name={t("roadmaps.productDetails.title")}
                says="edited"
                fields={
                  <EditedFields fields={productDetails.fields} of="product" />
                }
              />
            )}
          </Group>
        )}
      </div>
      {sameItems > 0 && (
        <p className="text-muted-foreground">
          {t("roadmaps.comparison.briefing.same", { count: sameItems })}
        </p>
      )}
    </div>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 @2xl:px-5 @2xl:first:pl-0 @2xl:last:pr-0">
      <h3 className="font-bold">{title}</h3>
      <ul className="flex max-w-120 list-disc flex-col gap-1.5 pl-5 wrap-break-word marker:text-muted-foreground">
        {children}
      </ul>
    </div>
  )
}

/** What an entry says of its change, and what it needs to say it. */
type Said =
  | { says: "moved"; from: string; to: string }
  | { says: "added" | "removed"; place: string }
  | { says: "order" }
  | { says: "edited"; fields: ReactElement }

/** A changed thing by its name, which goes to it on the page (S3), then what `says` of it. */
function Entry({
  change,
  goTo,
  name,
  ...said
}: {
  change: VersionChange
  goTo: GoTo
  name: ReactNode
} & Said) {
  const here = usePageHref()
  return (
    <li>
      <Trans
        i18nKey={`roadmaps.comparison.briefing.entries.${said.says}`}
        // One key's type stands for every key, so it wants all their values.
        values={{ place: "", from: "", to: "", ...said }}
        components={{
          name: (
            <a
              href={here}
              className="font-bold text-link underline decoration-2 underline-offset-4 outline-none hover:text-link-hover focus-visible:focus-link"
              onClick={(event) => {
                // Moves within the page: the address stays the comparison's.
                event.preventDefault()
                goTo(change)
              }}
            >
              {name}
            </a>
          ),
          route: <span className="inline-block" />,
          fields: said.says === "edited" ? said.fields : <></>,
        }}
      />
    </li>
  )
}
