import { useTranslation } from "react-i18next"

import type { MemberRole } from "@/domain/members/invitation"
import {
  type SHIPPED_ROLES,
  roleName,
  roleSummary,
  shippedRole,
} from "@/features/auth/role-name"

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
}

export function RolePicker({
  roles,
  selected,
  onChange,
  disabled,
}: RolePickerProps) {
  const { t } = useTranslation()
  return (
    <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 font-bold">{t("account.role")}</legend>
      {roles
        .toSorted((a, b) => rank(a) - rank(b))
        .map((role) => {
          const summary = roleSummary(role, t)
          return (
            <label
              key={role.id}
              className="flex cursor-pointer items-start gap-3 rounded-sm border-2 border-border p-3 has-checked:border-primary has-focus-visible:focus-ring"
            >
              <input
                type="radio"
                name="role"
                value={role.id}
                checked={selected === role.id}
                onChange={() => {
                  onChange(role.id)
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
