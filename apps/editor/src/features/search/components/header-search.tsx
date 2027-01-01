import { useQueryClient } from "@tanstack/react-query"
import { SearchIcon } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { useTranslation } from "react-i18next"

import { FilterField } from "@/components/filter-field"
import { MAIN_ID } from "@/components/layout/main-landmark"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/features/auth/use-auth"
import { useWorkspaceTenant } from "@/features/roadmaps/navigation/workspace-links"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { cn } from "@/lib/utils"

import { forgetOtherSearches } from "../organisation-items"
import { MAX_SEARCH_LENGTH, useOpenSearch } from "../search-address"

/**
 * The header's search of the organisation in view (STY-320 S1), in API mode alone: a box
 * from 1,280 px, and on a narrower window a button that opens the box under the header.
 * What was typed goes with a change of person or organisation (S11).
 */
export function HeaderSearch() {
  const tenantSlug = useWorkspaceTenant()?.tenantSlug
  const personId = heldApiSessionOf(useAuth().state)?.personId
  return (
    tenantSlug !== undefined && (
      <TenantSearch
        key={JSON.stringify([tenantSlug, personId])}
        tenantSlug={tenantSlug}
      />
    )
  )
}

function TenantSearch({ tenantSlug }: { tenantSlug: string }) {
  const { t } = useTranslation()
  const openSearch = useOpenSearch(tenantSlug)
  const client = useQueryClient()
  const [typed, setTyped] = useState("")
  const [open, setOpen] = useState(false)
  const boxId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    forgetOtherSearches(client, tenantSlug)
  }, [client, tenantSlug])

  return (
    // eslint-disable-next-line jsx-a11y-x/no-static-element-interactions -- It only hears what its button and box don't take.
    <div
      className="contents"
      onKeyDown={(event) => {
        // The box takes the first Escape to empty itself.
        if (!open || event.key !== "Escape" || event.defaultPrevented) return
        setOpen(false)
        buttonRef.current?.focus()
      }}
      onBlur={({ currentTarget, relatedTarget }) => {
        // Open, it lies over the page, where it would hide what has focus. Leaving the
        // window moves focus nowhere, and leaves the box as it is.
        if (relatedTarget && !currentTarget.contains(relatedTarget)) {
          setOpen(false)
        }
      }}
    >
      <Button
        ref={buttonRef}
        variant="header"
        size="icon"
        phone="compact"
        aria-expanded={open}
        aria-controls={boxId}
        className="xl:hidden"
        onClick={() => {
          // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- A phone opens its keyboard only for a box focused within the press.
          flushSync(() => {
            setOpen(!open)
          })
          if (!open) inputRef.current?.focus()
        }}
      >
        <SearchIcon aria-hidden="true" />
        <span className="sr-only">{t("search.title")}</span>
      </Button>
      <form
        id={boxId}
        role="search"
        aria-label={t("search.label")}
        onSubmit={(event) => {
          event.preventDefault()
          if (!openSearch(typed)) return
          setTyped("")
          setOpen(false)
          // To the results, as the box may close, and may be over the page they open on.
          document.getElementById(MAIN_ID)?.focus({ preventScroll: true })
        }}
        className={cn(
          "xl:static xl:order-none xl:block xl:w-80 xl:p-0",
          open
            ? "absolute inset-x-0 top-full z-40 bg-header px-4 pb-3 md:px-10"
            : "hidden",
        )}
      >
        <FilterField
          ref={inputRef}
          purpose="search"
          aria-label={t("search.label")}
          placeholder={t("search.label")}
          enterKeyHint="search"
          maxLength={MAX_SEARCH_LENGTH}
          value={typed}
          onValueChange={setTyped}
          clearLabel={t("search.clear")}
        />
      </form>
    </div>
  )
}
