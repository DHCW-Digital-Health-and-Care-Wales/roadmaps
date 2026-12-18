# STY-206: Decide whether the public results justify migrating the editor

- **Status**: Needs grilling — STY-241 assessment complete; review with design system team before grilling Q1
- **Type**: Docs
- **Area**: Docs
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-201, STY-205, STY-241 (hard)
- **Binding ADRs**: ADR-005, ADR-010, ADR-016, ADR-022
- **Suggested model**: Opus — weigh evidence against editor-only interaction risks

## Summary

Use the public trial and the three-repository assessment to decide whether
moving the editor's own styles to CSS Modules would simplify maintenance
without weakening accessibility or styling checks. Both apps keep shared tokens.

## Acceptance criteria

### S1: Compare like with like

**Given** STY-202's baseline and STY-205's results
**When** the owner considers the migration
**Then** show the before/after resource costs, accessibility and visual evidence,
and effort for the same maintenance task, separating token benefits from CSS changes
**And** explain how the proposed checks cover editor-only risks: dark mode,
Base UI portals, focus precedence, compact controls and resizable layouts.

### S2: Proceed only on a recorded decision

**Given** the owner's answer
**When** the outcome is recorded
**Then** proceeding requires no unresolved parity or budget failures, a named
maintenance benefit and accepted changes to ADR-005 and ADR-010 covering
coexistence, enforcement and final removal
**And** otherwise the editor retains Tailwind, STY-207–STY-216 stay unselectable
and the record states what would reopen the decision or the owner's disposition.

### S3: Price the work Tailwind and shadcn do today

**Given** the [editor safeguards](README.md#editor-safeguards)
**When** comparing CSS Modules with keeping the locked theme
**Then** map each existing check to its proposed replacement or retained owner,
including how new and updated shadcn components will be reviewed without
overwriting local adaptations or importing utility defaults
**And** identify any gaps that block proceeding. A smaller public stylesheet
alone does not justify losing a check or taking over Base UI behaviour.

## Open questions

- **Q1**: Is the benefit worth moving staff screens? A simple public link may
  need less CSS while an editor menu needs more state handling.
  - (a) Proceed if S2 is met. Prove the checks in STY-232
    before converting buttons in STY-207, then migrate through STY-216.
  - (b) Defer. Name the missing evidence or remediation and reassess before
    any editor styling change.
  - (c) Keep the editor on Tailwind with the new tokens. Close the remaining
    migration scope on the owner's instruction.

## Decisions

- **D1** (owner, 2026-12-16, [STY-202 D1–D7](../_archive/EPC-031-design-system-alignment/STY-202-public-site-shell.md#decisions)):
  S1 compares both maintenance exercises before and after public Tailwind
  removal, including custom check upkeep and any justified resource increases.
  The public migration supplies evidence, not approval to migrate the editor.
- **D2** (owner, 2026-12-16, EPC-031 sizing): S1 uses the STY-230 baseline
  confirmed in STY-202. S2's proceed requirement covers STY-232–STY-239
  as well as STY-207–STY-216, including preparation and removal checks.
- **D3** (owner, 2026-12-17, STY-202 review): use the
  [STY-205 D4 maintainability assessment](../_archive/EPC-031-design-system-alignment/STY-205-remove-public-tailwind.md#decisions)
  in S1 and S3. Compare ongoing upkeep with keeping the locked Tailwind
  theme, excluding temporary work needed only while both systems coexist.
  Name what became simpler specifically because of CSS Modules, not shared
  tokens. If the evidence shows no net maintenance benefit, recommend
  deferring or keeping Tailwind in the editor.
- **D4** (owner, 2026-12-17, design system consolidation discussion): pause
  here for [STY-241](../_archive/EPC-031-design-system-alignment/STY-241-assess-design-system-consolidation.md). When
  [reopening Q1](README.md#editor-pause-and-resume), distinguish upstream
  component adoption from the benefit of changing local CSS in S1 and S3.
  The assessment does not answer Q1 or waive S2.

## Starting point

Audited at `377a139f` on 2026-12-17 in the
[design system consolidation assessment](../../analysis/design-system-consolidation-assessment.md).
The assessment recommends Option C: shared DTCG tokens everywhere, layered reset-free
per-component CSS for simple controls and a typed `@dhcw/react` package encapsulating one
headless behaviour library (evaluated per Single Record's `DDR-022 §3`), keeping clinical
patterns in a separate clinical tier and keeping Roadmaps workflows and the zero-JS public
site local (`apps/public-site` consuming standalone token CSS only). It answers neither Q1
nor S2.

### Evidence still needed before proceeding with upstream adoption or editor migration

These are the assessment's **recommended** prerequisites (`O1–O2`, not yet owner-decided);
all three `Q1` options — proceed (`a`), defer (`b`) or keep Tailwind (`c`) — remain open
for the owner when `STY-206` is grilled:

1. **Upstream commitment (assessment decisions `T1–T9`):** acceptance of DHCW's Level 3
   `use-one-canonical-design-system.md` ADR, direct DHCW org authoring (retiring Single
   Record's single-writer personal mirror), and agreed rules for architecture (Option C),
   headless behaviour library, focus indicator (including forced-colours), dark-mode
   semantic taxonomy and root theme hook, staff density (40px/32px) and caller-supplied
   bilingual strings with zero bundled i18n runtime.
2. **Three-component upstream pilot (assessment _Upstream pilot in Roadmaps_):**
   observed pass results from swapping `ui/button`, `ui/input` and `FormField`/`FieldError`,
   and `ui/dropdown-menu` internals behind existing props on a spike branch across
   light/dark, EN/CY, desktop/phone, 320px/400% zoom, forced-colours, strict
   `style-src 'self'` CSP, dual-theme contrast, no-Preflight coexistence, an `ADR-022`
   upgrade rehearsal and full Sheets and API E2E, plus standalone `@dhcw/tokens` CSS
   verified against the public site's unchanged Lighthouse budgets, and owner acceptance
   of an `ADR-022` successor (`O5`).
3. **Editor-only CSS Modules comparison (S1 and S3, per D3–D4):** using
   [STY-205's D4 maintainability audit](../_archive/EPC-031-design-system-alignment/STY-205-remove-public-tailwind.md#s3---maintenance-comparison),
   compare keeping the locked Tailwind theme for the editor's remaining local shells,
   layouts and workflows beside `@dhcw/react` primitives (Q1c hybrid) against migrating
   all 160 editor files to CSS Modules (Q1a), including replacement checks for dark mode,
   portals, focus precedence and resizable layouts.
4. **Proposed early reassessment trigger if the owner chooses Q1(b) (defer):** accepted
   upstream decisions on `T1`, `T2` and `T4` (a subset of the full `T1–T9` adoption bar),
   or a published three-component pilot prerelease, whichever comes first.
