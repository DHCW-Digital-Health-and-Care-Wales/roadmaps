import { ArrowDownIcon, ArrowUpIcon } from "lucide-react"
import type { ReactNode } from "react"
import { Trans, useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import type { VersionChange } from "@/domain/roadmap/compare-versions"
import { useMediaQuery, WIDER_THAN_A_PHONE } from "@/lib/use-media-query"
import { cn } from "@/lib/utils"

import { ContentText } from "../components/content-text"
import { jumpTargetName } from "../placement-navigation/jump-targets"
import type { ChangeJump } from "./use-change-jump"

/**
 * Which of a comparison's changes the reader is at, and the way to the one before and
 * the one after (STY-287 S4). Focus stays on the button, so a step says where it went.
 */
export function ChangeSteps({
  changes,
  jump: { at, steppedTo, step, stepsProps },
}: {
  changes: readonly VersionChange[]
  jump: ChangeJump
}) {
  const { t } = useTranslation()
  const position = { at: at + 1, total: changes.length }
  return (
    <div
      className="flex grow items-center justify-between gap-3 md:justify-end"
      {...stepsProps}
    >
      <span className="text-body-xs tabular-nums">
        {at < 0
          ? t("roadmaps.comparison.steps.total", { count: changes.length })
          : t("roadmaps.comparison.steps.at", position)}
      </span>
      <div className="flex shrink-0 gap-2">
        <StepButton
          label={t("roadmaps.comparison.steps.previous")}
          icon={<ArrowUpIcon aria-hidden="true" />}
          end={at <= 0}
          onStep={() => {
            step(-1)
          }}
        />
        <StepButton
          label={t("roadmaps.comparison.steps.next")}
          icon={<ArrowDownIcon aria-hidden="true" />}
          end={at === changes.length - 1}
          onStep={() => {
            step(1)
          }}
        />
      </div>
      <p role="status" className="sr-only">
        {steppedTo && (
          <Trans
            i18nKey="roadmaps.comparison.steps.gone"
            values={position}
            components={{ name: <ChangeName change={steppedTo} /> }}
          />
        )}
      </p>
    </div>
  )
}

function StepButton({
  label,
  icon,
  end,
  onStep,
}: {
  label: string
  icon: ReactNode
  /** Whether there is nowhere further to go: it does nothing, and keeps focus. */
  end: boolean
  onStep: () => void
}) {
  const wide = useMediaQuery(WIDER_THAN_A_PHONE)
  return (
    <Button
      variant="secondary"
      size={wide ? "sm" : "icon"}
      title={wide ? undefined : label}
      aria-disabled={end}
      onClick={onStep}
    >
      {/* Faded inside, so the button's own focus indicator stays whole. */}
      <span className="inline-flex items-center gap-1.5 group-aria-disabled/button:opacity-50">
        {icon}
        <span className={cn(!wide && "sr-only")}>{label}</span>
      </span>
    </Button>
  )
}

function ChangeName({ change }: { change: VersionChange }) {
  const { t } = useTranslation()
  switch (change.kind) {
    case "product-details":
      return t("roadmaps.productDetails.title")
    case "order":
      return t("roadmaps.comparison.steps.order", {
        place: jumpTargetName(change.placement, t),
      })
    case "changed":
      return <ContentText value={change.after.title} />
    default:
      return <ContentText value={change.item.title} />
  }
}
