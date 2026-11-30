import { Building2Icon } from "lucide-react"
import { useTranslation } from "react-i18next"

import type { NavigationForm } from "@/components/layout/app-shell"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { tenantName } from "@/features/auth/tenant-name"

import { ShownText } from "../components/content-text"
import { useContent } from "../hooks/use-content"
import { useWorkspaceTenant } from "./workspace-links"

/** A short slug reads as a monogram in the rail (`DHCW`); any other is an icon (D19). */
function monogramOf(tenantSlug: string): string | null {
  return tenantSlug.length <= 4 && !tenantSlug.includes("-")
    ? tenantSlug.toUpperCase()
    : null
}

/**
 * Whose workspace this is, at the top of the navigation (STY-109 Design 1A): the
 * organisation's name in full, or in a rail a monogram or an icon, its name in a tooltip
 * and for a screen reader. Nothing in Sheets mode. `EPC-030` turns it into the tenant
 * switcher.
 */
export function OrganisationBand({ form }: { form: NavigationForm }) {
  const { t } = useTranslation()
  const content = useContent()
  const tenant = useWorkspaceTenant()
  if (!tenant) return null
  const name = content(tenantName(tenant))

  if (form === "rail") {
    const monogram = monogramOf(tenant.tenantSlug)
    return (
      <div className="flex justify-center border-b border-sidebar-border px-1 py-3">
        <Tooltip>
          <TooltipTrigger
            render={
              <p className="flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-sidebar-border px-1 text-body-xs font-bold" />
            }
          >
            {monogram === null ? (
              <Building2Icon aria-hidden="true" className="size-4" />
            ) : (
              <span aria-hidden="true">{monogram}</span>
            )}
            <span className="sr-only">
              {t("layout.navigation.organisation")}:{" "}
              <ShownText content={name} />
            </span>
          </TooltipTrigger>
          <TooltipContent side="right">
            <ShownText content={name} />
          </TooltipContent>
        </Tooltip>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-0.5 border-b border-sidebar-border px-4 py-3">
      <p className="text-body-xs">{t("layout.navigation.organisation")}</p>
      <p className="flex items-start gap-2 text-body font-bold wrap-anywhere">
        <Building2Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <ShownText content={name} />
      </p>
    </div>
  )
}
