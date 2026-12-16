# STY-239: Prove both apps are ready to lose Tailwind

- **Status**: Needs grilling — requires STY-206 approval and all converted surfaces
- **Type**: Refactor + Docs
- **Area**: Infrastructure + Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-214, STY-215, STY-235, STY-236, STY-237 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010, ADR-016
- **Suggested model**: Opus — reconcile both apps and prove replacement checks before removal

## Summary

Check that every screen has its own styles and every safeguard has a
replacement before retiring Tailwind. Try updating a shared editor control
without losing local adaptations. Keep the reset, checks and tooling in
place until STY-216.

## Acceptance criteria

### S1: Every surface has a native owner (STY-216 S1)

**Given** both apps, including screens added during migration
**When** maintainers check what would lose styling without Tailwind
**Then** the inventory accounts for defaults, visually hidden text, responsive
states, animation, templates, class builders and generated components
**And** any remaining consumer blocks removal until its conversion is delivered.

### S2: The replacement checks can protect an updated control (STY-216 S4)

**Given** STY-206's check inventory and the local shadcn adaptations
**When** maintainers rehearse adding or updating a wrapper without utility defaults
**Then** its local variants and Base UI behaviour survive, and the replacement
checks reject a deliberately off-token control
**And** each retiring check has evidence of an equivalent failure or a reason
the invalid state can no longer be expressed. A gap blocks STY-216.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) authorises removal preparation.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): prepare the inventory and
  wrapper evidence for [STY-216](STY-216-retire-tailwind.md#decisions) after
  all five branches finish. Do not retire checks here. STY-216 confirms the
  evidence against the final removal, clean builds and both apps' behaviour.
