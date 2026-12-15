// @lint-as src/features/fixture/module.ts
// Pure TypeScript modules follow the same class-list and primitive rules.
import { cn } from "@/lib/utils"

const ROWS = "auto-rows-fr"

export const BAD_CLASSES = "bg-red-500" // ✗ Unknown class detected: bg-red-500
export const GOOD_CLASSES = "bg-primary text-primary-foreground"
export const badPrimitive = "var(--nhsw-primary-text-colour)" // ✗ primitive outside globals.css
export const badCn = cn("p-2", ROWS) // ✗ Class list in a variable lint cannot read
export const goodCn = cn("p-2", GOOD_CLASSES)
