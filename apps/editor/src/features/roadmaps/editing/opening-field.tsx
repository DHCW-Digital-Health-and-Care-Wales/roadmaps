import {
  type Ref,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { cn } from "@/lib/utils"

import { FieldError } from "../components/field-error"

export interface OpeningFieldProps {
  label: ReactNode
  /**
   * Names the field after its button's "Change", "Add" or "Close", for assistive
   * technology: "organisations".
   */
  subject: string
  /** What the field holds, shown on one line while it is shut; `null` for nothing. */
  summary: ReactNode
  /** Said in place of `summary` while the field holds nothing: "No organisations". */
  none: string
  /** Said of the field under its label, shut or open (STY-038 S5). */
  hint?: ReactNode
  /**
   * What is wrong with what the field holds, as an instruction: said under its hint,
   * shut or open, and describing its button and its controls (STY-155 S2).
   */
  error?: string | undefined
  /** The field's button, which a form focuses when the field keeps it open. */
  ref?: Ref<HTMLButtonElement> | undefined
  /**
   * The field's controls, drawn only while it is open; `focusOnOpen` is the `ref` of
   * the one that takes focus as it opens, which is whenever that control is first
   * drawn, so give it to one that stays for as long as the field is open. What the
   * controls change is the caller's to hold, so shutting the field keeps it.
   */
  children: (focusOnOpen: (control: HTMLElement | null) => void) => ReactNode
  /**
   * Called as the field is shut by its button, for a field that holds more than its
   * controls show as kept, such as text typed but not yet added (STY-037 S19).
   */
  onShut?: (() => void) | undefined
}

/**
 * A form field of many controls that opens on request (EPC-009, _A field that opens on
 * request_). Shut, as it always starts: its label, one line of what it holds and a
 * button, "Change", or "Add" while it holds nothing. Open: the button reads "Close" and
 * says the field is open, and the controls show in place, as a group named by the label,
 * with focus on the one the field names. Shutting puts focus on the button; the
 * controls leave the page a frame later, once the Collapsible's animations end, so a
 * component test awaits their removal.
 */
export function OpeningField({
  label,
  subject,
  summary,
  none,
  hint,
  error,
  ref,
  children,
  onShut,
}: OpeningFieldProps) {
  const { t } = useTranslation()
  const id = useId()
  const labelId = `${id}-label`
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy =
    [hintId, errorId].filter((each) => each !== undefined).join(" ") ||
    undefined
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const setButton = (button: HTMLButtonElement | null) => {
    buttonRef.current = button
    if (typeof ref === "function") ref(button)
    else if (ref) ref.current = button
  }
  // The control is drawn only while the field is open, so it arrives as the field opens.
  const [control, setControl] = useState<HTMLElement | null>(null)
  useEffect(() => {
    control?.focus()
  }, [control])

  const action = open ? "close" : summary === null ? "add" : "change"
  return (
    <Collapsible
      open={open}
      onOpenChange={(opening) => {
        if (!opening) {
          onShut?.()
          // Not every browser focuses a button it is pressed with (Safari), and the
          // control that held focus is about to go.
          buttonRef.current?.focus()
        }
        setOpen(opening)
      }}
      className="flex flex-col gap-1.5"
    >
      <div className="flex items-center justify-between gap-3">
        <p id={labelId} className="font-bold">
          {label}
        </p>
        <CollapsibleTrigger
          render={
            <Button
              ref={setButton}
              type="button"
              variant="secondary"
              size="sm"
              aria-describedby={describedBy}
            />
          }
        >
          {t(`roadmaps.edit.openingField.${action}`)}{" "}
          <span className="sr-only">{subject}</span>
        </CollapsibleTrigger>
      </div>
      {hintId !== undefined &&
        (typeof hint === "string" ? (
          <p id={hintId} className="text-muted-foreground">
            {hint}
          </p>
        ) : (
          <div
            id={hintId}
            className="flex flex-col gap-1.5 text-muted-foreground"
          >
            {hint}
          </div>
        ))}
      {error && errorId && <FieldError id={errorId}>{error}</FieldError>}
      {!open &&
        (summary === null ? (
          <p className="text-muted-foreground">{none}</p>
        ) : (
          <div className="wrap-break-word">{summary}</div>
        ))}
      <CollapsibleContent
        render={
          <fieldset
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            className="flex min-w-0 flex-col gap-2.5"
          />
        }
      >
        {children(setControl)}
      </CollapsibleContent>
    </Collapsible>
  )
}

/** Announce a change to the open field and offer Undo beside the message. */
export function OpeningFieldStatus({
  serial,
  text,
  quiet,
  children,
}: {
  serial: number | undefined
  text: string
  quiet: boolean
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1.5 text-body-xs",
        quiet && "sr-only",
      )}
    >
      <p role="status">
        {/* A new node each time, so a message said twice is announced twice. */}
        <span key={serial}>{text}</span>
      </p>
      {children}
    </div>
  )
}
