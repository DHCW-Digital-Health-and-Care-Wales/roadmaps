import { ListFilterIcon, XIcon } from "lucide-react"
import { useRef, type ComponentProps } from "react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"

export interface FilterFieldProps extends Omit<
  ComponentProps<"input">,
  "type" | "value" | "onChange" | "className"
> {
  value: string
  onValueChange: (value: string) => void
  /**
   * Called when cleared via the inline button or Escape; defaults to
   * `onValueChange("")`.
   */
  onClear?: () => void
  /** Screen-reader name for the inline clear button. */
  clearLabel: string
  /** Layout classes for the outer `InputGroup` (for example `flex-1`). */
  className?: string
}

/**
 * A single-line DHCW field that filters a list, built on `InputGroup`: leading filter icon,
 * `type="search"` input (`autoComplete="off"`, `spellCheck={false}`), conditional inline
 * clear button returning focus to the input, and Escape clearing non-empty text without
 * bubbling to close a containing drawer or panel.
 */
export function FilterField({
  value,
  onValueChange,
  onClear,
  clearLabel,
  className,
  ref,
  onKeyDown,
  ...props
}: FilterFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const setInput = (element: HTMLInputElement | null) => {
    inputRef.current = element
    if (typeof ref === "function") {
      const cleanup = ref(element)
      if (typeof cleanup === "function") {
        return () => {
          inputRef.current = null
          cleanup()
        }
      }
      return undefined
    }
    if (ref) ref.current = element
    return undefined
  }
  const clear = () => {
    if (onClear) onClear()
    else onValueChange("")
    inputRef.current?.focus()
  }

  return (
    <InputGroup className={className}>
      <InputGroupAddon align="inline-start">
        <ListFilterIcon aria-hidden="true" />
      </InputGroupAddon>
      <InputGroupInput
        autoComplete="off"
        spellCheck={false}
        {...props}
        ref={setInput}
        type="search"
        value={value}
        onChange={(event) => {
          onValueChange(event.currentTarget.value)
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event)
          if (event.defaultPrevented) return
          // With text, Escape empties the field; in an empty one it bubbles to close
          // any containing drawer or panel.
          if (props.disabled || event.key !== "Escape" || value === "") return
          event.preventDefault()
          event.stopPropagation()
          clear()
        }}
      />
      {value !== "" && !props.disabled && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton onClick={clear}>
            <XIcon aria-hidden="true" />
            <span className="sr-only">{clearLabel}</span>
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  )
}
