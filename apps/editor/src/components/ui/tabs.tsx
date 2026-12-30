// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. Only upstream's
// `line` look is here, laid flat: a row of bold labels over a hairline, the open one
// with a 4px bar in the primary colour. DHCW's own boxed tabs become a plain list of
// links on a phone, where these stay tabs and wrap. Upstream's `default` (pill) variant
// and vertical orientation are gone. The bar is an `after:` border, not a background, so
// it survives forced colours and never hides `focus-visible:focus-fill`; `data-active:`
// text or background on the tab itself would sort after the fill and beat it. The panel,
// a tab stop in Base UI, takes `focus-visible:focus-ring`. An inactive panel is unmounted
// unless a caller passes `keepMounted`. `TabsList` adds `layout="equal"`: on a phone, tabs
// of one width on one row, whose labels may take two lines (STY-303). `layout="frame"` is
// for the framed paper's plum strip, as `Button`'s `frame` variant is: in its colours, with
// no hairline, and no taller than the buttons beside them (STY-308). `UnseenTabs`
// (two-bar-paper.tsx) measures a copy of its labels, so keep the padding, gap and type there
// the same as here.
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

function TabsList({
  className,
  layout = "wrap",
  ...props
}: TabsPrimitive.List.Props & { layout?: "wrap" | "equal" | "frame" }) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-layout={layout}
      className={cn(
        "group/tabs-list flex flex-wrap border-b border-border data-[layout=frame]:flex-nowrap data-[layout=frame]:border-b-0 data-[layout=equal]:max-sm:flex-nowrap sm:gap-1",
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
        "relative inline-flex h-10 shrink-0 items-center justify-center px-1.5 text-body-xs font-bold whitespace-nowrap text-foreground outline-none select-none group-data-[layout=frame]/tabs-list:h-8 group-data-[layout=frame]/tabs-list:px-3 group-data-[layout=frame]/tabs-list:text-snapshot-frame-foreground after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:border-b-4 after:border-primary after:opacity-0 group-data-[layout=frame]/tabs-list:not-focus-visible:after:border-snapshot-frame-foreground hover:bg-muted group-data-[layout=frame]/tabs-list:not-focus-visible:hover:bg-snapshot-frame-hover focus-visible:focus-fill focus-visible:after:border-focus-foreground max-sm:group-data-[layout=equal]/tabs-list:h-auto max-sm:group-data-[layout=equal]/tabs-list:min-h-10 max-sm:group-data-[layout=equal]/tabs-list:min-w-0 max-sm:group-data-[layout=equal]/tabs-list:flex-1 max-sm:group-data-[layout=equal]/tabs-list:px-0.5 max-sm:group-data-[layout=equal]/tabs-list:py-1.5 max-sm:group-data-[layout=equal]/tabs-list:whitespace-normal sm:px-4 sm:text-body data-active:after:opacity-100",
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
