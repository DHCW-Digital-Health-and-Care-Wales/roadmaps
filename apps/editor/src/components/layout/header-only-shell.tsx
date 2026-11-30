import { useRef, type ReactNode } from "react"

import { AppFooter } from "./app-footer"
import { AppHeader } from "./app-header"
import { MAIN_ID } from "./main-landmark"
import { useFocusOnNavigation, useRescueFocus } from "./main-focus"
import { PageContainer } from "./page-container"
import { SkipLink } from "./skip-link"
import { PhaseBanner } from "./phase-banner"

export interface HeaderOnlyShellProps {
  /** Header controls, composed by the root route, as `AppShell`'s. */
  headerActions: ReactNode
  children: ReactNode
}

/**
 * The page frame outside any tenant's workspace (STY-109 D4): sign-in, a refusal, "No
 * organisation access" and what follows a sign-in. `AppShell`'s skip link, header, phase
 * banner, main landmark and footer, with no navigation, drawer or search, since there is
 * nothing yet to navigate.
 */
export function HeaderOnlyShell({
  headerActions,
  children,
}: HeaderOnlyShellProps) {
  const mainRef = useRef<HTMLElement>(null)
  useFocusOnNavigation(mainRef)
  useRescueFocus(mainRef)

  return (
    <div className="flex min-h-svh flex-col">
      <SkipLink main={mainRef} />
      <AppHeader actions={headerActions} />
      <PhaseBanner
        onDismiss={() => {
          mainRef.current?.focus({ preventScroll: true })
        }}
      />
      <main
        ref={mainRef}
        id={MAIN_ID}
        tabIndex={-1}
        className="flex flex-1 flex-col bg-muted outline-none"
      >
        <PageContainer className="flex flex-1 flex-col pt-6 pb-8 sm:pt-8">
          {children}
        </PageContainer>
      </main>
      <AppFooter />
    </div>
  )
}
