import { type ReactNode, useId, useState } from "react"
import { useTranslation } from "react-i18next"

import { DisclosureTrigger } from "@/components/layout/disclosure-trigger"
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"

import { ChangedTag } from "../editing/edit-controls"
import { useContent } from "../hooks/use-content"
import { RoadmapFacts } from "./roadmap-facts"
import { RoadmapSwatch } from "./roadmap-swatch"

type ProductDetailsField =
  "vision" | "serviceDescription" | "family" | "category"

export interface ProductDetailsProps {
  /** The roadmap or saved snapshot fields as shown. */
  roadmap: Pick<
    Roadmap,
    | "statusLabel"
    | "productLead"
    | "lastUpdated"
    | "vision"
    | "serviceDescription"
    | "family"
    | "colour"
    | "category"
  >
  /** The details have a pending change, tagged "Changed" while they are closed. */
  changed?: boolean
  /** The `id` of the button that opens them. */
  triggerId?: string | undefined
  /** Controls at the foot of the open details, such as Edit. */
  actions?: ReactNode
}

/**
 * The one line under a roadmap's title (STY-065 S2, S3): a list named "Roadmap
 * details" of its facts, ending in "Product details", a disclosure closed until
 * pressed, since what it holds is about the product the roadmap is for (STY-024): a
 * heading holding a text button with a chevron, a Changed tag beside it while closed
 * and a change is pending. The line wraps between its items. Open, it shows under the
 * line each of the vision, service description, family, with its colour (STY-028 S1),
 * and category, under its label, only when it has one; text keeps its line breaks. A
 * roadmap with none says so, so editing has a place to start. `actions` end what it
 * shows.
 */
export function ProductDetails({
  roadmap,
  changed = false,
  triggerId,
  actions,
}: ProductDetailsProps) {
  const { t } = useTranslation()
  const headingId = useId()
  const [open, setOpen] = useState(false)

  const content = useContent()
  const fields = [
    { key: "vision", value: roadmap.vision },
    { key: "serviceDescription", value: roadmap.serviceDescription },
    { key: "family", value: roadmap.family },
    { key: "category", value: roadmap.category },
  ]
    .filter(
      (field): field is { key: ProductDetailsField; value: LocalisedText } =>
        field.value !== null,
    )
    .map(({ key, value }) => ({ key, value: content(value) }))
    .filter(({ value }) => value.text !== "")

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      render={<section aria-labelledby={headingId} className="flex flex-col" />}
    >
      <ul
        aria-label={t("roadmaps.facts.name")}
        className="flex flex-wrap items-center gap-x-5 text-body-xs"
      >
        <RoadmapFacts roadmap={roadmap} />
        <li className="flex items-center gap-x-2">
          <h2 id={headingId} className="text-body-xs">
            <DisclosureTrigger open={open} id={triggerId}>
              {t("roadmaps.productDetails.title")}
            </DisclosureTrigger>
          </h2>
          {!open && changed && <ChangedTag />}
        </li>
      </ul>
      <CollapsibleContent
        variant="details"
        className="mt-2 mb-1 flex max-w-prose flex-col gap-4"
      >
        {fields.length === 0 ? (
          <p className="text-muted-foreground">
            {t("roadmaps.productDetails.empty")}
          </p>
        ) : (
          <dl className="flex flex-col gap-3">
            {fields.map(({ key, value }) => (
              <div key={key} className="flex flex-col gap-0.5">
                <dt className="font-bold">
                  {t(`roadmaps.productDetails.fields.${key}`)}
                </dt>
                <dd className="flex items-stretch gap-2.5">
                  {/* The family's colour, as it will be published (STY-028 S1). */}
                  {key === "family" && (
                    <RoadmapSwatch colour={roadmap.colour} />
                  )}
                  <span
                    lang={value.lang}
                    className="min-w-0 wrap-break-word whitespace-pre-line"
                  >
                    {value.text}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        )}
        {actions}
      </CollapsibleContent>
    </Collapsible>
  )
}
