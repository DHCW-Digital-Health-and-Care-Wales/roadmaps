// @lint-as src/features/fixture/fixture.tsx
// Each line ending `// ✗ <text>` must be reported with a message containing <text>;
// every other line must lint clean, so keep each case on one line. Not app code: never
// imported or built. One case per rule, and per spelling of a rule's own pattern.
import { cva } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva("")
const active = true
const base = {}
const ROWS = "auto-rows-fr"
const ROWS_BY = ["auto-rows-fr"]
const ITEM_CLASSES = "rounded-lg"
const rowClasses = "auto-rows-fr"
const className: string | undefined = undefined
const classNames = "auto-rows-fr"
const TONE = { idleClasses: "auto-rows-fr" }
const props = { className: "auto-rows-fr" }
const nestedClasses = { idle: { text: "auto-rows-fr" } }

// globals.css removes Tailwind's default colours, type sizes, shadows, radii, fonts and
// letter-spacing.
export const s1UnknownClasses = [
  <div className="bg-red-500" />, // ✗ Unknown class detected: bg-red-500
  <div className="text-sm" />, // ✗ Unknown class detected: text-sm
  <div className="shadow-md" />, // ✗ Unknown class detected: shadow-md
  <div className="rounded-xs" />, // ✗ Unknown class detected: rounded-xs
  <div className="font-serif" />, // ✗ Unknown class detected: font-serif
  <div className="tracking-tight" />, // ✗ Unknown class detected: tracking-tight
  buttonVariants({ variant: "secondary", className: "bg-red-500" }), // ✗ Unknown class detected: bg-red-500
  buttonVariants({ class: "bg-red-600" }), // ✗ Unknown class detected: bg-red-600
]

export const TONE_CLASSES = "bg-zinc-500" // ✗ Unknown class detected: bg-zinc-500

export const stateClasses = {
  idle: "bg-zinc-400", // ✗ Unknown class detected: bg-zinc-400
  busy: "bg-status-warning-fg",
}

export const s1SemanticUtilities = [
  <div className="bg-primary text-primary-foreground text-body shadow-control" />,
  <div className="font-heading text-heading-xl font-medium rounded-md ring-1 ring-border" />,
  <div className="font-mono" />,
]

export const s1PrimaryAsText = [
  <div className="text-primary" />, // ✗ text-primary uses the primary fill as text
  <div className="decoration-primary" />, // ✗ use decoration-link
  <div className="hover:text-primary-hover" />, // ✗ use text-link
  <div className="text-primary-foreground" />,
]

export const s2ArbitraryValues = [
  <div className="text-[13px]" />, // ✗ Arbitrary text value
  <div className="text-(color:--x)" />, // ✗ Arbitrary text value
  <div className="bg-[oklch(0.5_0.1_250)]" />, // ✗ Arbitrary bg value
  <div className="[color:red]" />, // ✗ Arbitrary color
  <div className="[font-variant-emoji:emoji]" />, // ✗ Arbitrary font-variant-emoji
  <div className="[--primary:red]" />, // ✗ Custom properties are set in globals.css
  <div className="leading-6" />, // ✗ leading-* sets type by hand
  <div className="tracking-[0.1em]" />, // ✗ tracking-* sets type by hand
  <div className="rounded-tl-(--x)" />, // ✗ Arbitrary radius
  <div className="drop-shadow-(--x)" />, // ✗ Arbitrary drop-shadow value
  <div className="font-[Comic_Sans_MS]" />, // ✗ Arbitrary font
  <div className="bg-linear-[to_right,red_1px,transparent_1px]" />, // ✗ Arbitrary gradient
  <div className="bg-radial-[at_50%_0%,color-mix(in_oklch,red,transparent)]" />, // ✗ Arbitrary gradient
  <div className="bg-conic-(--x)" />, // ✗ Arbitrary gradient
  <div className="bg-linear-to-r from-muted to-card" />,
  <div className="max-h-(--available-height) w-[37rem] min-w-[96px] grid-cols-[auto_1fr]" />,
  <div className="bg-size-[56px_56px] transition-[border-color,box-shadow]" />,
]

export const s3DarkAndFocus = [
  <div className="dark:bg-muted" />, // ✗ dark: colour override
  <div className="[.dark_&]:bg-muted" />, // ✗ Theme selector in a class
  <button className="focus-visible:bg-muted" />, // ✗ Only a focus utility styles focus here
  <button className="has-focus-visible:border-input" />, // ✗ Only a focus utility styles focus here
  <div className="group-focus-visible:ring-1" />, // ✗ Ad-hoc focus style
  <button className="focus-visible:focus-fill [&:focus-visible]:bg-muted" />, // ✗ Ad-hoc focus style
  <div className="group-[:focus]:text-link" />, // ✗ Ad-hoc focus style
  <div className="has-focus-visible:focus-ring" />,
  <a className="sr-only focus:not-sr-only focus:fixed focus:top-2.5 focus:focus-fill focus:px-3" />,
  <div className="group-has-focus-visible:text-foreground dark:hidden" />,
]

export const s4BackDoors = [
  <span style={{ backgroundColor: "#fff" }} />, // ✗ Design property in an inline style
  <span style={{ borderTopColor: "red" }} />, // ✗ Design property in an inline style
  <span style={{ borderBottomLeftRadius: 4 }} />, // ✗ Design property in an inline style
  <span style={{ fontVariantEmoji: "emoji" }} />, // ✗ Design property in an inline style
  <span style={{ "background-color": "red" }} />, // ✗ Design property in an inline style
  <span style={{ "--x": "red" } as React.CSSProperties} />, // ✗ may only map onto a semantic token
  <span style={{ "--normal-bg": "var(--popover)" } as React.CSSProperties} />,
  <span style={{ position: "absolute", width: 10, transform: "none", gridColumn: 2 }} />,
  <span style={active ? { width: 10 } : undefined} />,
  <span style={base} />, // ✗ Write an inline style as an object literal
  <span style={{ ...base, width: 10 }} />, // ✗ without spreads
  <span style={active ? base : undefined} />, // ✗ Write an inline style as an object literal
  <span style={active ? ({ "--x": "var(--y)" } as React.CSSProperties) : undefined} />,
  <span style={base as React.CSSProperties} />, // ✗ Write an inline style as an object literal
  <svg fill="#fff" />, // ✗ Literal colour in an SVG attribute
  <stop stopColor={"#000"} />, // ✗ Literal colour in an SVG attribute
  <svg color={`#fff`} />, // ✗ Literal colour in an SVG attribute
  <svg fill={active ? "red" : "none"} />, // ✗ Literal colour in an SVG attribute
  <svg stroke={active && "#000"} />, // ✗ Literal colour in an SVG attribute
  <svg fill={active ? "currentColor" : "none"} stroke={`url(#${String(active)})`} />,
  <svg fill={String(active) === "selected" ? "currentColor" : "none"} />,
  <svg fill="none" stroke="currentColor" />,
  <div className="bg-(--nhsw-link-colour)" />, // ✗ primitive outside globals.css
  <div className="bg-(--dhcw-source-nhswales-link-colour)" />, // ✗ primitive outside globals.css
  <div className="bg-(--dhcw-nhswales-link-colour)" />, // ✗ primitive outside globals.css
  <div className="bg-(--app-held-sidebar-accent)" />, // ✗ primitive outside globals.css
  <span style={{ "--x": "var(--app-dark-link)" } as React.CSSProperties} />, // ✗ primitive outside globals.css
]

export const s4ClassVariables = [
  <div className={active ? ROWS : undefined} />, // ✗ Class list in a variable lint cannot read
  <div className={cn("p-2", active && ROWS)} />, // ✗ Class list in a variable lint cannot read
  <div className={cn(active ? "p-2" : ROWS)} />, // ✗ Class list in a variable lint cannot read
  <div className={cn(ROWS || "p-2")} />, // ✗ Class list in a variable lint cannot read
  <div className={`p-2 ${ROWS}`} />, // ✗ Class list in a variable lint cannot read
  <div className={cn(["p-2", ROWS])} />, // ✗ Class list in a variable lint cannot read
  <div className={cn(active && (active ? ROWS : "p-2"))} />, // ✗ Class list in a variable lint cannot read
  <div className={cn("p-2", ROWS_BY[0])} />, // ✗ Class list in a variable lint cannot read
  <div className={TONE.idleClasses} />, // ✗ Class list in a variable lint cannot read
  <div className={cn("p-2", active && ITEM_CLASSES, rowClasses, className, classNames)} />,
  <div className={cn(props.className, nestedClasses.idle.text, stateClasses["busy"])} />,
]

const layoutStyle: React.CSSProperties = { color: "red" } // ✗ Design property in an inline style
export { layoutStyle }

export const s8OpacityModifiers = [
  <div className="bg-foreground/20" />, // ✗ Opacity modifier on a colour
  <div className="group/button w-1/2 opacity-50 disabled:opacity-50" />,
]
