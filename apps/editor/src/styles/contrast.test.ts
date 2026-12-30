import { contrast, resolvedRoles } from "@roadmaps/design-tokens/testing"
import shared from "@roadmaps/design-tokens/tokens.css?raw"
import { describe, expect, it } from "vitest"

import css from "./globals.css?raw"

/**
 * WCAG contrast of the semantic tokens, in both themes (ADR-010): every text pair 4.5:1
 * (1.4.3), every control boundary and focus indicator 3:1 (1.4.11). `--border` is
 * decorative and exempt. `--primary` is a fill, never text: text on it is
 * `--primary-foreground`, and links use `--link`. A new semantic token adds its pairs here.
 * Lint rejects opacity-modified colours (`bg-destructive/10`), so every tint the app
 * shows is a token with its pairs here.
 */

const TEXT_PAIRS: readonly (readonly [
  foreground: string,
  background: string,
])[] = [
  ["foreground", "background"],
  ["foreground", "muted"],
  ["card-foreground", "card"],
  ["popover-foreground", "popover"],
  ["primary-foreground", "primary"],
  ["primary-foreground", "primary-hover"],
  ["secondary-foreground", "secondary"],
  ["secondary-foreground", "secondary-hover"],
  ["muted-foreground", "muted"],
  ["muted-foreground", "background"],
  ["muted-foreground", "card"],
  ["muted-foreground", "popover"],
  ["accent-foreground", "accent"],
  ["destructive-foreground", "destructive-fill"],
  ["destructive-foreground", "destructive-hover"],
  ["background", "link"],
  ["background", "link-hover"],
  ["destructive", "background"],
  ["destructive", "card"],
  ["destructive", "muted"],
  ["destructive", "popover"],
  ["link", "background"],
  ["link", "card"],
  ["link", "muted"],
  ["link", "popover"],
  ["link", "status-warning-bg"],
  ["link-hover", "background"],
  ["link-hover", "card"],
  ["link-hover", "muted"],
  ["link-hover", "popover"],
  ["link-hover", "status-warning-bg"],
  ["focus-foreground", "focus"],
  ["status-neutral-fg", "status-neutral-bg"],
  ["status-info-fg", "status-info-bg"],
  ["status-info-fg", "card"],
  ["status-success-fg", "status-success-bg"],
  ["status-success-fg", "background"],
  ["status-warning-fg", "status-warning-bg"],
  ["status-warning-fg", "background"],
  ["status-warning-fg", "card"],
  ["status-danger-fg", "status-danger-bg"],
  ["language-cy-fg", "language-cy-bg"],
  ["header-foreground", "header"],
  ["header-foreground", "header-hover"],
  ["sidebar-foreground", "sidebar"],
  ["sidebar-primary-foreground", "sidebar-primary"],
  ["sidebar-accent-foreground", "sidebar-accent"],
  ["snapshot-frame-foreground", "snapshot-frame"],
  ["snapshot-frame-foreground", "snapshot-frame-hover"],
  ["snapshot-frame", "card"],
  ["snapshot-frame", "background"],
  ["snapshot-frame", "muted"],
  ["snapshot-frame", "popover"],
  ["link-hover", "status-info-bg"],
]

/** Where controls and their focus indicators sit. */
const SURFACES = ["background", "card", "popover", "muted"] as const

/** What `focus-fill` replaces: the fills of buttons and button-styled links. */
const FILLS = [
  "primary",
  "secondary",
  "muted",
  "accent",
  "background",
  "destructive-fill",
] as const

const TEXT_MINIMUM = 4.5
const NON_TEXT_MINIMUM = 3

describe("contrast", () => {
  it("measures WCAG ratios", () => {
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21)
    expect(contrast("#212b32", "#ffffff")).toBeCloseTo(14.42, 1)
  })

  describe.each(["light", "dark"])("%s theme", (theme) => {
    const roles = resolvedRoles(shared, css, theme)
    function resolve(token: string) {
      const value = roles[`--${token}`]
      if (value === undefined)
        throw new Error(`${theme}: --${token} is not declared`)
      return value
    }
    const ratio = (a: string, b: string) => contrast(resolve(a), resolve(b))

    it.each(TEXT_PAIRS)("text %s on %s is at least 4.5:1", (fg, bg) => {
      expect(ratio(fg, bg)).toBeGreaterThanOrEqual(TEXT_MINIMUM)
    })

    it.each(["background", "card"])(
      "the moved mark's edge (--status-success-border) on %s is at least 3:1",
      (surface) => {
        expect(ratio("status-success-border", surface)).toBeGreaterThanOrEqual(
          NON_TEXT_MINIMUM,
        )
      },
    )

    it.each(["background", "status-info-bg"])(
      "the unpublished draft strip's border (--status-info-border) on %s is at least 3:1",
      (surface) => {
        expect(ratio("status-info-border", surface)).toBeGreaterThanOrEqual(
          NON_TEXT_MINIMUM,
        )
      },
    )

    it.each(SURFACES)(
      "a control boundary (--input) on %s is at least 3:1",
      (surface) => {
        expect(ratio("input", surface)).toBeGreaterThanOrEqual(NON_TEXT_MINIMUM)
      },
    )

    // The indicator is two colours, yellow and dark. Whichever meets the surface carries
    // it: the dark bar or ring on light surfaces, the yellow on navy.
    it.each(SURFACES)(
      "the focus indicator on %s is at least 3:1",
      (surface) => {
        const best = Math.max(
          ratio("focus", surface),
          ratio("focus-foreground", surface),
        )
        expect(best).toBeGreaterThanOrEqual(NON_TEXT_MINIMUM)
      },
    )

    // Focus must change the control visibly, not by hue alone: its fill turns yellow at
    // 3:1 from what it was, or the dark bar under it shows against the page.
    it.each(FILLS)(
      "focusing a %s control changes it by at least 3:1",
      (fill) => {
        const change = Math.max(
          ratio("focus", fill),
          ratio("focus-foreground", "background"),
        )
        expect(change).toBeGreaterThanOrEqual(NON_TEXT_MINIMUM)
      },
    )

    // The header is navy in both themes: its buttons' borders are controls, and
    // the focus indicator's yellow part is what shows on it.
    it("the header's borders and focus indicator are at least 3:1 on it", () => {
      expect(ratio("header-border", "header")).toBeGreaterThanOrEqual(
        NON_TEXT_MINIMUM,
      )
      expect(ratio("focus", "header")).toBeGreaterThanOrEqual(NON_TEXT_MINIMUM)
    })

    // API-mode navigation marks private edits and the active filter bar in yellow on
    // navy and on active-blue rows (STY-219 Pass 3 Design 2C).
    it.each(["sidebar", "sidebar-accent"])(
      "the navigation's yellow mark (--focus) on %s is at least 3:1",
      (surface) => {
        expect(ratio("focus", surface)).toBeGreaterThanOrEqual(NON_TEXT_MINIMUM)
      },
    )

    // Framed-paper read-only snapshot chrome (STY-188 D7, STY-229 S2): frame border on
    // the paper sheet, button border on the frame bar, and focus indicator on the frame.
    it("the snapshot frame's stamp, button border and focus indicator are at least 3:1", () => {
      expect(ratio("snapshot-frame", "card")).toBeGreaterThanOrEqual(
        NON_TEXT_MINIMUM,
      )
      expect(
        ratio("snapshot-frame-foreground", "snapshot-frame"),
      ).toBeGreaterThanOrEqual(NON_TEXT_MINIMUM)
      const bestFocus = Math.max(
        ratio("focus", "snapshot-frame"),
        ratio("focus-foreground", "snapshot-frame"),
      )
      expect(bestFocus).toBeGreaterThanOrEqual(NON_TEXT_MINIMUM)
    })

    // Primary split buttons use `--header-border` as the 1px vertical seam between
    // their two halves (STY-217 D3): it must meet 3:1 against both resting and hovered fills.
    it.each(["primary", "primary-hover"])(
      "a primary split-button seam (--header-border) on %s is at least 3:1",
      (fill) => {
        expect(ratio("header-border", fill)).toBeGreaterThanOrEqual(
          NON_TEXT_MINIMUM,
        )
      },
    )

    it("keeps the focus indicator's two parts 3:1 apart", () => {
      expect(ratio("focus", "focus-foreground")).toBeGreaterThanOrEqual(
        NON_TEXT_MINIMUM,
      )
    })
  })
})
