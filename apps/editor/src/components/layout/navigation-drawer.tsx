import { MenuIcon, XIcon } from "lucide-react"
import {
  type MouseEvent,
  type ReactNode,
  type RefObject,
  use,
  useRef,
} from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { isPlainClick } from "@/lib/plain-click"
import { cn } from "@/lib/utils"

import {
  NavigationDrawerContext,
  type NavigationDrawerHandle,
} from "./navigation-drawer-context"
import { NavigationLandmark } from "./navigation-landmark"
import { NavigationChangeSummaryContext } from "./navigation-change-summary"
import { UnpublishedDot } from "./unpublished-dot"

export interface NavigationMenuButtonProps {
  /** `header` on the navy top bar, `secondary` on the page. */
  variant: "header" | "secondary"
}

/**
 * The button that opens the navigation's drawer, where the shell has one (narrower than
 * a desktop); elsewhere nothing. The shell's top bar starts with one, and a roadmap's
 * sticky strip with another once stuck (STY-054 D8, D9): closing the drawer returns
 * focus to the one that opened it. While any roadmap has unpublished changes it carries a
 * dot and its name says how many (STY-055 D4), since the drawer hides the navigation's
 * own count.
 */
export function NavigationMenuButton({ variant }: NavigationMenuButtonProps) {
  const { t } = useTranslation()
  const drawer = use(NavigationDrawerContext)
  const summary = use(NavigationChangeSummaryContext)
  if (!drawer) return null
  const count = summary.count ?? 0
  return (
    <SheetTrigger
      handle={drawer}
      render={
        <Button
          variant={variant}
          size="icon"
          phone={variant === "header" ? "compact" : "default"}
          className="relative"
        />
      }
    >
      <MenuIcon aria-hidden="true" />
      {count > 0 && (
        <UnpublishedDot
          // The ring cuts the dot from the button, whose colour it stands on; on yellow
          // focus fill, both header and sticky triggers turn the dot dark on yellow.
          className={cn(
            "absolute top-1 right-1 size-2.5 ring-2 group-focus-visible/button:bg-focus-foreground",
            variant === "header"
              ? "bg-focus ring-header"
              : "bg-status-info-border ring-background",
          )}
        />
      )}
      <span className="sr-only">
        {count > 0
          ? t(summary.menuKey, { roadmaps: count })
          : t("layout.navigation.menu")}
      </span>
    </SheetTrigger>
  )
}

export interface NavigationDrawerProps {
  handle: NavigationDrawerHandle
  /** Where focus goes once a link in the drawer is chosen: the page it leads to. */
  page: RefObject<HTMLElement | null>
  /** The search, sharing the top row with Close menu (STY-061 S10, D5). */
  search: ReactNode
  /** Above the top row: whose workspace this is, in API mode (STY-109 Design 1A). */
  head?: ReactNode
  children: ReactNode
}

/**
 * A link in the drawer was pressed to open its page here: a plain click, as the router
 * follows; one with a modifier key opens it elsewhere, leaving this page as it is.
 */
function isPlainLinkClick(event: MouseEvent): boolean {
  return (
    isPlainClick(event) &&
    event.target instanceof Element &&
    !!event.target.closest("a[href]")
  )
}

/**
 * The navigation as a drawer over the page, from the screen's left edge (STY-054 S5): a
 * modal dialog, so focus stays in it while it is open. Closing it returns focus to the
 * menu button that opened it, unless a link was chosen: then it closes and focus moves
 * to the page, as on any navigation (S1). Its top row holds the search and Close menu,
 * so "Menu" names it without showing (STY-061 D5); it opens with focus on Close menu, so
 * a phone's keyboard stays shut until the search is chosen (D7).
 */
export function NavigationDrawer({
  handle,
  page,
  search,
  head,
  children,
}: NavigationDrawerProps) {
  const { t } = useTranslation()
  const chosenRef = useRef(false)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  // Back to the menu button that opened it, unless a link was chosen. Read more than once
  // as it closes, so the choice clears only as it opens. Base UI would move on from
  // `<main>` to its first tabbable element, so focus is moved to the page once closed.
  const returnToMenuButton = () => !chosenRef.current
  return (
    <Sheet
      handle={handle}
      onOpenChange={(open) => {
        if (open) chosenRef.current = false
      }}
      onOpenChangeComplete={(open) => {
        if (!open && chosenRef.current)
          page.current?.focus({ preventScroll: true })
      }}
    >
      <SheetContent
        onClick={(event) => {
          if (!isPlainLinkClick(event)) return
          chosenRef.current = true
          handle.close()
        }}
        initialFocus={closeButtonRef}
        finalFocus={returnToMenuButton}
      >
        <SheetTitle className="sr-only">
          {t("layout.navigation.menu")}
        </SheetTitle>
        {head}
        <NavigationLandmark
          top={
            <>
              {search}
              <SheetClose
                ref={closeButtonRef}
                render={
                  <Button
                    variant="header"
                    size="icon"
                    className="ms-auto shrink-0"
                  />
                }
              >
                <XIcon aria-hidden="true" />
                <span className="sr-only">
                  {t("layout.navigation.closeMenu")}
                </span>
              </SheetClose>
            </>
          }
        >
          {children}
        </NavigationLandmark>
      </SheetContent>
    </Sheet>
  )
}
