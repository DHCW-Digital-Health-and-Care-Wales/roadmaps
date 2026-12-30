import { ArrowDownIcon, ArrowUpIcon } from "lucide-react"
import type { ReactNode } from "react"
import { Trans, useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import type { VersionChange } from "@/domain/roadmap/compare-versions"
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
  named,
}: {
  changes: readonly VersionChange[]
  jump: ChangeJump
  /** Whether the buttons show their names, or their arrows alone. */
  named: boolean
}) {
  const { t } = useTranslation()
  const position = { at: at + 1, total: changes.length }
  return (
    // As narrow as its longest word before the row it is in wraps.
    <div
      className="flex grow basis-[min-content] items-center gap-3"
      {...stepsProps}
    >
      <span
        className={cn(
          COUNT_CLASSES,
          "grow",
          named ? "text-right whitespace-nowrap" : "text-center",
        )}
      >
        {at < 0
          ? t("roadmaps.comparison.steps.total", { count: changes.length })
          : t("roadmaps.comparison.steps.at", position)}
      </span>
      <StepButtons
        named={named}
        atStart={at <= 0}
        atEnd={at === changes.length - 1}
        onStep={step}
      />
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

const COUNT_CLASSES = "text-body-xs tabular-nums"

/** As wide as `ChangeSteps` with its buttons named gets at any of `total` changes. */
export function WidestChangeSteps({ total }: { total: number }) {
  const { t } = useTranslation()
  return (
    <div className="flex items-center gap-3">
      <span
        className={cn(COUNT_CLASSES, "before:content-[attr(data-count)]")}
        // Drawn from here, so that the page never holds the words of a count twice.
        data-count={t("roadmaps.comparison.steps.at", { at: total, total })}
      />
      <StepButtons named />
    </div>
  )
}

function StepButtons({
  named,
  atStart = false,
  atEnd = false,
  onStep,
}: {
  named: boolean
  atStart?: boolean
  atEnd?: boolean
  onStep?: ChangeJump["step"]
}) {
  const { t } = useTranslation()
  return (
    <div className="flex shrink-0 gap-2">
      <StepButton
        label={t("roadmaps.comparison.steps.previous")}
        icon={<ArrowUpIcon aria-hidden="true" />}
        named={named}
        end={atStart}
        onStep={() => {
          onStep?.(-1)
        }}
      />
      <StepButton
        label={t("roadmaps.comparison.steps.next")}
        icon={<ArrowDownIcon aria-hidden="true" />}
        named={named}
        end={atEnd}
        onStep={() => {
          onStep?.(1)
        }}
      />
    </div>
  )
}

function StepButton({
  label,
  icon,
  named,
  end,
  onStep,
}: {
  label: string
  icon: ReactNode
  named: boolean
  /** Whether there is nowhere further to go: it does nothing, and keeps focus. */
  end: boolean
  onStep: () => void
}) {
  return (
    <Button
      variant="secondary"
      size={named ? "sm" : "icon"}
      title={named ? undefined : label}
      aria-disabled={end}
      onClick={onStep}
    >
      {/* Faded inside, so the button's own focus indicator stays whole. */}
      <span className="inline-flex items-center gap-1.5 group-aria-disabled/button:opacity-50">
        {icon}
        <span className={cn(!named && "sr-only")}>{label}</span>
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
