// @lint-as src/features/fixture/primitive-restyle-fixture.tsx
// Each line ending `// ✗ <text>` must be reported with a message containing <text>;
// every other line must lint clean, so keep each case on one line. Not app code: never
// imported or built.
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { InputGroup } from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"

// Layout classes on styled primitives are allowed.
export const allowedLayout = [
  <Button className="mt-4 w-full shrink-0 sm:w-auto" />,
  <Alert className="mb-6 max-w-2xl" />,
  <Input className="flex-1 max-w-40" />,
  <InputGroup className="flex-1" />,
  <Button className="ms-auto self-start" />,
]

// Non-layout look and size overrides on styled primitives are rejected.
export const rejectedRestyles = [
  <Button className="bg-muted" />, // ✗ "bg-muted" is not allowed on <Button>
  <Button className="text-muted-foreground" />, // ✗ "text-muted-foreground" is not allowed on <Button>
  <Label className="text-body-xs" />, // ✗ "text-body-xs" is not allowed on <Label>
  <Input className="font-mono" />, // ✗ "font-mono" is not allowed on <Input>
  <InputGroup className="bg-muted" />, // ✗ "bg-muted" is not allowed on <InputGroup>
  <InputGroup className="h-12" />, // ✗ "h-12" is not allowed on <InputGroup>
  <Alert className="border-border" />, // ✗ "border-border" is not allowed on <Alert>
  <Button className="rounded-none" />, // ✗ "rounded-none" is not allowed on <Button>
  <Button className="px-3" />, // ✗ "px-3" is not allowed on <Button>
  <Button className="gap-1" />, // ✗ "gap-1" is not allowed on <Button>
  <Button className="h-12" />, // ✗ "h-12" is not allowed on <Button>
  <Button className="min-h-10" />, // ✗ "min-h-10" is not allowed on <Button>
  <Button className="size-8" />, // ✗ "size-8" is not allowed on <Button>
  <Alert className="shadow-popup" />, // ✗ "shadow-popup" is not allowed on <Alert>
]

// Structural primitive contracts: Skeleton takes caller dimensions, not colour or radius;
// Collapsible / CollapsibleContent take layout and spacing, not visual look overrides.
export const structuralContracts = [
  <Skeleton className="h-4 w-48 max-w-full" />,
  <Skeleton className="size-4" />,
  <Skeleton className="bg-card" />, // ✗ "bg-card" is not allowed on <Skeleton>
  <Skeleton className="rounded-full" />, // ✗ "rounded-full" is not allowed on <Skeleton>
  <Collapsible className="flex flex-col gap-1.5" />,
  <CollapsibleContent className="flex flex-col gap-3 pl-11" />,
  <CollapsibleContent className="border-l-4" />, // ✗ "border-l-4" is not allowed on <CollapsibleContent>
  <CollapsibleContent className="bg-card" />, // ✗ "bg-card" is not allowed on <CollapsibleContent>
]
