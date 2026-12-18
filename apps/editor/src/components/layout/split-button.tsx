import { ChevronDownIcon } from "lucide-react"
import { type ComponentProps, type ReactNode, type Ref, useState } from "react"

import { Button } from "@/components/ui/button"
import { ButtonGroup, ButtonGroupSeparator } from "@/components/ui/button-group"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

type SplitButtonMenuSide = ComponentProps<typeof DropdownMenuContent>["side"]
type SplitButtonMenuAlign = ComponentProps<typeof DropdownMenuContent>["align"]

export interface SplitButtonProps extends Omit<
  ComponentProps<typeof Button>,
  "variant" | "size" | "iconBelow" | "phone" | "wrap" | "join"
> {
  /**
   * Secondary actions (`DropdownMenuItem`s) behind the trailing caret. Omit (or pass
   * `null`/`undefined`) to collapse to a plain `Button` with no `role="group"` wrapper.
   */
  menu?: ReactNode
  /** Accessible name for the `role="group"` container when `menu` is present. */
  groupLabel: string
  /** Accessible name for the trailing caret trigger when `menu` is present. */
  menuLabel: string
  /** Button look shared by both halves and the split separator. */
  variant?: "default" | "secondary"
  /** Height shared by both halves (`default` = 40px, `sm` = 32px). */
  size?: "default" | "sm"
  /**
   * Forwarded to the primary half alone so `phone="compact"` narrows horizontal padding
   * below `sm` while keeping both halves identically tall (`40px`).
   */
  phone?: "default" | "compact"
  /** Which side of the caret trigger the secondary menu opens on. */
  side?: SplitButtonMenuSide
  /** Alignment of the secondary menu relative to the caret trigger. */
  align?: SplitButtonMenuAlign
  /** Ref for the trailing caret trigger (e.g. to return focus from a menu-opened dialog). */
  menuTriggerRef?: Ref<HTMLButtonElement>
  /** Fires after the secondary menu finishes opening or closing (`useMenuChoice`). */
  onMenuOpenChangeComplete?: (open: boolean) => void
}

/**
 * Reusable, copy-free split button (STY-217 D3): a primary `Button` paired with a
 * trailing `DropdownMenu` caret inside upstream shadcn `ButtonGroup` + `ButtonGroupSeparator`.
 * A single `disabled`/`focusableWhenDisabled` drives both halves and the separator; when
 * `menu` is omitted, it collapses to a plain `Button` without a `role="group"` wrapper.
 */
export function SplitButton({
  menu,
  groupLabel,
  menuLabel,
  variant = "default",
  size = "default",
  phone = "default",
  side = "top",
  align = "end",
  disabled = false,
  focusableWhenDisabled = false,
  menuTriggerRef,
  onMenuOpenChangeComplete,
  children,
  ...buttonProps
}: SplitButtonProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  if (disabled && menuOpen) {
    setMenuOpen(false)
  }

  const primary = (
    <Button
      variant={variant}
      size={size}
      phone={phone}
      disabled={disabled}
      focusableWhenDisabled={focusableWhenDisabled}
      {...buttonProps}
    >
      {children}
    </Button>
  )

  if (menu === undefined || menu === null || menu === false) {
    return primary
  }

  const caretSize = size === "sm" ? "icon-sm" : "icon"

  return (
    <ButtonGroup aria-label={groupLabel}>
      {primary}
      <ButtonGroupSeparator
        aria-hidden="true"
        variant={variant}
        disabled={disabled}
      />
      <DropdownMenu
        open={!disabled && menuOpen}
        onOpenChange={(next) => {
          setMenuOpen(!disabled && next)
        }}
        onOpenChangeComplete={onMenuOpenChangeComplete}
      >
        <DropdownMenuTrigger
          ref={menuTriggerRef}
          disabled={disabled}
          aria-label={menuLabel}
          render={
            <Button
              variant={variant}
              size={caretSize}
              focusableWhenDisabled={focusableWhenDisabled}
            />
          }
        >
          <ChevronDownIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent side={side} align={align} className="w-auto">
          {menu}
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  )
}
