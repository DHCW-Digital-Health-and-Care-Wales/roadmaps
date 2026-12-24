// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. Only upstream's
// `line` look is here, laid flat: a row of bold labels over a hairline, the open one
// with a 4px bar in the primary colour. DHCW's own boxed tabs become a plain list of
// links on a phone, where these stay tabs and wrap. Upstream's `default` (pill) variant
// and vertical orientation are gone. The bar is an `after:` border, not a background, so
// it survives forced colours and never hides `focus-visible:focus-fill`; `data-active:`
// text or background on the tab itself would sort after the fill and beat it. The panel,
// a tab stop in Base UI, takes `focus-visible:focus-ring`. An inactive panel is unmounted
// unless a caller passes `keepMounted`.
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"
import { cn } from "@/lib/utils"

function Tabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("flex flex-col gap-6", className)}
      {...props}
    />
  )
}

function TabsList({ className, ...props }: TabsPrimitive.List.Props) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        "flex flex-wrap border-b border-border sm:gap-1",
        className,
      )}
      {...props}
    />
  )
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "relative inline-flex h-10 shrink-0 items-center justify-center px-1.5 text-body-xs font-bold whitespace-nowrap text-foreground outline-none select-none after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:border-b-4 after:border-primary after:opacity-0 hover:bg-muted focus-visible:focus-fill focus-visible:after:border-focus-foreground sm:px-4 sm:text-body data-active:after:opacity-100",
        className,
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("outline-none focus-visible:focus-ring", className)}
      {...props}
    />
  )
}

export { Tabs, TabsContent, TabsList, TabsTrigger }
