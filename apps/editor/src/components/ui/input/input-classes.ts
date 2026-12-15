// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. The look is
// DHCW's text input (src/components/forms/_input.scss at the pinned release): a 2px
// --input border, square corners, body text, at least 40px tall, the `focus-ring` on
// focus and a destructive border when `aria-invalid`.

/** Shared with `Textarea` and `NativeSelect`, so form fields look alike. */
export const inputClasses =
  "w-full min-w-0 rounded-none border-2 border-input bg-background p-2 text-body text-foreground outline-none placeholder:text-muted-foreground focus-visible:focus-ring disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive"
