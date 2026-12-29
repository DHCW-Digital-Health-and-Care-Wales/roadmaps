import { useTranslation } from "react-i18next"

import type { MemberRole } from "@/domain/members/invitation"
import {
  type SHIPPED_ROLES,
  roleName,
  roleSummary,
  shippedRole,
} from "@/features/auth/role-name"
import { cn } from "@/lib/utils"

const ORDER = [
  "product_lead",
  "viewer",
  "admin",
] as const satisfies readonly (typeof SHIPPED_ROLES)[number][]
function rank(role: MemberRole) {
  const shipped = shippedRole(role)
  return shipped === undefined ? ORDER.length : ORDER.indexOf(shipped)
}

interface RolePickerProps {
  roles: readonly MemberRole[]
  selected: string | undefined
  onChange: (role: string) => void
  disabled: boolean
  /**
   * The ID of what explains why the role can't change now (STY-113 D14): the choices stay
   * focusable and described by it, but changing them does nothing.
   */
  guardedBy?: string | undefined
}

export function RolePicker({
  roles,
  selected,
  onChange,
  disabled,
  guardedBy,
}: RolePickerProps) {
  const { t } = useTranslation()
  const guarded = guardedBy !== undefined
  return (
    <fieldset
      disabled={disabled}
      aria-describedby={guardedBy}
      className="flex min-w-0 flex-col gap-2"
    >
      <legend className="mb-2 font-bold">{t("account.role")}</legend>
      {roles
        .toSorted((a, b) => rank(a) - rank(b))
        .map((role) => {
          const summary = roleSummary(role, t)
          return (
            <label
              key={role.id}
              className={cn(
                // `has-focus` rather than `has-focus-visible`: WebKit drops `:focus-visible`
                // when arrow keys move between native radio buttons (DEF-084).
                "flex items-start gap-3 rounded-sm border-2 border-border p-3 has-checked:border-primary has-focus:focus-ring",
                // Guarded, it reads as unavailable, beside the reason it names.
                guarded ? "cursor-not-allowed opacity-60" : "cursor-pointer",
              )}
            >
              <input
                type="radio"
                name="role"
                value={role.id}
                checked={selected === role.id}
                aria-disabled={guarded || undefined}
                onChange={() => {
                  if (!guarded) onChange(role.id)
                }}
                className="mt-0.5 size-5 shrink-0 accent-primary outline-none"
              />
              <span className="min-w-0 wrap-anywhere">
                <span className="font-bold">{roleName(role, t)}</span>
                {summary && (
                  <span className="block text-body-xs text-muted-foreground">
                    {summary}
                  </span>
                )}
              </span>
            </label>
          )
        })}
    </fieldset>
  )
}
