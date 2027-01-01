import { useId } from "react"
import { Trans } from "react-i18next"

import { Button } from "@/components/ui/button"

import { WrittenText } from "../components/content-text"

export interface WhichTagProps {
  typed: string
  /** The tags a name may mean, those the item already has among them. */
  sharing: (name: string) => readonly string[]
  /** Called with `typed` and the tag chosen. */
  onChoose: (typed: string, tag: string) => void
}

/**
 * Asks which tag `typed` means, where it is the Welsh name of more than one (STY-317 D3):
 * a button each, a `[data-tag-control="choice"]`. Nothing for any other name.
 */
export function WhichTag({ typed, sharing, onChoose }: WhichTagProps) {
  const questionId = useId()
  const tags = sharing(typed)
  if (tags.length === 0) return null
  return (
    <div
      role="group"
      aria-labelledby={questionId}
      className="flex flex-col gap-1.5"
    >
      <p id={questionId} className="text-body-xs">
        <Trans
          i18nKey="roadmaps.edit.tags.which"
          components={{ typed: <WrittenText written="cy" text={typed} /> }}
        />
      </p>
      <div className="flex flex-wrap gap-2">
        {tags.map((tag) => (
          <Button
            key={tag}
            type="button"
            variant="secondary"
            size="sm"
            wrap
            data-tag-control="choice"
            className="max-w-full text-left wrap-anywhere"
            onClick={() => {
              onChoose(typed, tag)
            }}
          >
            <WrittenText written="en" text={tag} />
          </Button>
        ))}
      </div>
    </div>
  )
}
