<!-- @lint-as src/features/fixture/fixture.svelte -->
<!-- Each marked line must be reported with a message containing its marker text;
     every other line must lint clean, so keep each case on one line. Not app code:
     never imported or built. One case per rule, and per spelling of a rule's pattern. -->
<script lang="ts">
  import { cva } from "class-variance-authority"
  import { cn } from "@/lib/utils"

  const buttonVariants = cva("")
  const active = true
  const base = "width: 10px"
  const style: string | undefined = undefined
  const colour = "red"
  const ROWS = "auto-rows-fr"
  const ROWS_BY = ["auto-rows-fr"]
  const ITEM_CLASSES = "rounded-lg"
  const rowClasses = "auto-rows-fr"
  const className: string | undefined = undefined
  const classNames = "auto-rows-fr"
  const TONE = { idleClasses: "auto-rows-fr" }
  const props = { class: "auto-rows-fr", className: "auto-rows-fr" }
  const nestedClasses = { idle: { text: "auto-rows-fr" } }

  export const s1VariantCalls = [
    buttonVariants({ variant: "secondary", className: "bg-red-500" }), // ✗ Unknown class detected: bg-red-500
    buttonVariants({ class: "bg-red-600" }), // ✗ Unknown class detected: bg-red-600
  ]

  export const TONE_CLASSES = "bg-zinc-500" // ✗ Unknown class detected: bg-zinc-500

  export const stateClasses = {
    idle: "bg-zinc-400", // ✗ Unknown class detected: bg-zinc-400
    busy: "bg-status-warning-fg",
  }
</script>

<!-- s1UnknownClasses: globals.css removes Tailwind's default colours, type sizes, shadows, radii, fonts and letter-spacing. -->
<div class="bg-red-500"></div> <!-- ✗ Unknown class detected: bg-red-500 -->
<div class="text-sm"></div> <!-- ✗ Unknown class detected: text-sm -->
<div class="shadow-md"></div> <!-- ✗ Unknown class detected: shadow-md -->
<div class="rounded-xs"></div> <!-- ✗ Unknown class detected: rounded-xs -->
<div class="font-serif"></div> <!-- ✗ Unknown class detected: font-serif -->
<div class="tracking-tight"></div> <!-- ✗ Unknown class detected: tracking-tight -->
<div class={{ "bg-red-500": active }}></div> <!-- ✗ Unknown class detected: bg-red-500 -->
<div class:bg-red-500={active}></div> <!-- ✗ Unknown class detected: bg-red-500 -->

<!-- s1SemanticUtilities -->
<div class="bg-primary text-primary-foreground text-body shadow-control"></div>
<div class="font-heading text-heading-xl font-medium rounded-md ring-1 ring-border"></div>
<div class="font-mono"></div>
<div class={{ "bg-primary": active }}></div>

<!-- s1PrimaryAsText -->
<div class="text-primary"></div> <!-- ✗ text-primary uses the primary fill as text -->
<div class="decoration-primary"></div> <!-- ✗ use decoration-link -->
<div class="hover:text-primary-hover"></div> <!-- ✗ use text-link -->
<div class="text-primary-foreground"></div>

<!-- s2ArbitraryValues -->
<div class="text-[13px]"></div> <!-- ✗ Arbitrary text value -->
<div class="text-(color:--x)"></div> <!-- ✗ Arbitrary text value -->
<div class="bg-[oklch(0.5_0.1_250)]"></div> <!-- ✗ Arbitrary bg value -->
<div class="[color:red]"></div> <!-- ✗ Arbitrary color -->
<div class="[font-variant-emoji:emoji]"></div> <!-- ✗ Arbitrary font-variant-emoji -->
<div class="[--primary:red]"></div> <!-- ✗ Custom properties are set in globals.css -->
<div class="leading-6"></div> <!-- ✗ leading-* sets type by hand -->
<div class="tracking-[0.1em]"></div> <!-- ✗ tracking-* sets type by hand -->
<div class="rounded-tl-(--x)"></div> <!-- ✗ Arbitrary radius -->
<div class="drop-shadow-(--x)"></div> <!-- ✗ Arbitrary drop-shadow value -->
<div class="font-[Comic_Sans_MS]"></div> <!-- ✗ Arbitrary font -->
<div class="bg-linear-[to_right,red_1px,transparent_1px]"></div> <!-- ✗ Arbitrary gradient -->
<div class="bg-radial-[at_50%_0%,color-mix(in_oklch,red,transparent)]"></div> <!-- ✗ Arbitrary gradient -->
<div class="bg-conic-(--x)"></div> <!-- ✗ Arbitrary gradient -->
<div class="bg-linear-to-r from-muted to-card"></div>
<div class="max-h-(--available-height) w-[37rem] min-w-[96px] grid-cols-[auto_1fr]"></div>
<div class="bg-size-[56px_56px] transition-[border-color,box-shadow]"></div>

<!-- s3DarkAndFocus -->
<div class="dark:bg-muted"></div> <!-- ✗ dark: colour override -->
<div class="[.dark_&]:bg-muted"></div> <!-- ✗ Theme selector in a class -->
<button type="button" class="focus-visible:bg-muted"></button> <!-- ✗ Only a focus utility styles focus here -->
<button type="button" class="has-focus-visible:border-input"></button> <!-- ✗ Only a focus utility styles focus here -->
<div class="group-focus-visible:ring-1"></div> <!-- ✗ Ad-hoc focus style -->
<button type="button" class="focus-visible:focus-fill [&:focus-visible]:bg-muted"></button> <!-- ✗ Ad-hoc focus style -->
<div class="group-[:focus]:text-link"></div> <!-- ✗ Ad-hoc focus style -->
<div class="has-focus-visible:focus-ring"></div>
<a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:top-2.5 focus:focus-fill focus:px-3"></a>
<div class="group-has-focus-visible:text-foreground dark:hidden"></div>

<!-- s4BackDoors: inline styles, SVG paint, primitives, <style> -->
<span style="width: 10px"></span> <!-- ✗ Use style:<property> directives instead of a style attribute -->
<span style={base}></span> <!-- ✗ Use style:<property> directives instead of a style attribute -->
<span {style}></span> <!-- ✗ Use style:<property> directives instead of a style attribute -->
<span style:background-color="#fff"></span> <!-- ✗ Design property in an inline style -->
<span style:border-top-color="red"></span> <!-- ✗ Design property in an inline style -->
<span style:border-bottom-left-radius="4px"></span> <!-- ✗ Design property in an inline style -->
<span style:font-variant-emoji="emoji"></span> <!-- ✗ Design property in an inline style -->
<span style:color={colour}></span> <!-- ✗ Design property in an inline style -->
<span style:--x="red"></span> <!-- ✗ may only map onto a semantic token -->
<span style:--x={colour}></span> <!-- ✗ may only map onto a semantic token -->
<span style:--x="var(--{colour})"></span> <!-- ✗ may only map onto a semantic token -->
<span style:--x={active ? "red" : undefined}></span> <!-- ✗ may only map onto a semantic token -->
<span style:--normal-bg="var(--popover)"></span>
<span style:--x={active ? "var(--y)" : undefined}></span>
<span style:position="absolute" style:width="10px" style:transform="none" style:grid-column="2"></span>
<span style:height={active ? "10px" : undefined}></span>
<svg fill="#fff"></svg> <!-- ✗ Literal colour in an SVG attribute -->
<svg fill="#{colour}"></svg> <!-- ✗ Literal colour in an SVG attribute -->
<stop stop-color={"#000"}></stop> <!-- ✗ Literal colour in an SVG attribute -->
<svg color={`#fff`}></svg> <!-- ✗ Literal colour in an SVG attribute -->
<svg fill={active ? "red" : "none"}></svg> <!-- ✗ Literal colour in an SVG attribute -->
<svg stroke={active && "#000"}></svg> <!-- ✗ Literal colour in an SVG attribute -->
<svg fill={active ? "currentColor" : "none"} stroke={`url(#${String(active)})`}></svg>
<svg stroke="url(#{colour})"></svg>
<svg fill={String(active) === "selected" ? "currentColor" : "none"}></svg>
<svg fill="none" stroke="currentColor"></svg>
<div class="bg-(--nhsw-link-colour)"></div> <!-- ✗ primitive outside globals.css -->
<span style:--x="var(--app-dark-link)"></span> <!-- ✗ primitive outside globals.css -->
<span style:--nhsw-link-colour="var(--link)"></span> <!-- ✗ primitive outside globals.css -->

<!-- s4ClassVariables -->
<div class={active ? ROWS : undefined}></div> <!-- ✗ Class list in a variable lint cannot read -->
<div class="p-2 {ROWS}"></div> <!-- ✗ Class list in a variable lint cannot read -->
<div class={[active && ROWS]}></div> <!-- ✗ Class list in a variable lint cannot read -->
<div class={cn("p-2", active && ROWS)}></div> <!-- ✗ Class list in a variable lint cannot read -->
<div class={cn(active ? "p-2" : ROWS)}></div> <!-- ✗ Class list in a variable lint cannot read -->
<div class={cn(ROWS || "p-2")}></div> <!-- ✗ Class list in a variable lint cannot read -->
<div class={`p-2 ${ROWS}`}></div> <!-- ✗ Class list in a variable lint cannot read -->
<div class={cn(["p-2", ROWS])}></div> <!-- ✗ Class list in a variable lint cannot read -->
<div class={cn(active && (active ? ROWS : "p-2"))}></div> <!-- ✗ Class list in a variable lint cannot read -->
<div class={cn("p-2", ROWS_BY[0])}></div> <!-- ✗ Class list in a variable lint cannot read -->
<div class={TONE.idleClasses}></div> <!-- ✗ Class list in a variable lint cannot read -->
<div class={cn("p-2", active && ITEM_CLASSES, rowClasses, className, classNames)}></div>
<div class={cn(props.class, props.className, nestedClasses.idle.text, stateClasses["busy"])}></div>

<!-- s8OpacityModifiers -->
<div class="bg-foreground/20"></div> <!-- ✗ Opacity modifier on a colour -->
<div class="group/button w-1/2 opacity-50 disabled:opacity-50"></div>

<style>.x { width: 10px; }</style> <!-- ✗ Component <style> block bypasses the locked theme -->
