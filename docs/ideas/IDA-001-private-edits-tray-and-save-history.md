# IDA-001: Private edits tray and save history on a roadmap

- **Status**: Spark — deferred from the private-edits design review to consider after the
  core drafting and publishing work lands
- **Audience**: Product Lead + Tenant Admin
- **Area**: Editor
- **Raised**: 2026-12-14
- **Origin**: Owner design review of
  [Private edits and Save to shared draft UX analysis](../analysis/scratch-and-draft-save-ux-analysis.md)
  (Design `1C`, artboards `1C1`–`1C5`), where Design `1A` (quiet status in the bottom
  editing bar) was chosen for `STY-186`
- **Related**:
  [Private edits and Save to shared draft UX analysis](../analysis/scratch-and-draft-save-ux-analysis.md),
  `STY-186`, `STY-187`, `STY-188`
- **Promoted to**: none

## Problem

When a Product Lead makes several private edits across a long roadmap — or returns days
later to pick up half-finished changes — the bottom editing bar only tells them how many
private edits they have and when they were last saved privately. To remember which items
they touched, check whether a recent edit was safely saved, or undo just one item's
changes, they have to scroll the whole roadmap looking for changed badges or open the
"Save to shared draft" dialog just to read the summary list.

## The idea

Keep the bottom editing bar calm and compact by default, while offering an optional
expandable tray that opens on demand to show:

- **What you have edited privately**: a quick list of each changed item (or product detail)
  with one-click undo per item, without having to hunt for it down the page.
- **Per-edit save status and recent save history**: reassurance about which private edits
  are safely saved privately versus still waiting after a drop in connection, alongside
  quick visibility into recent saves on that roadmap.

On small phone screens the bar stays out of the way until opened, keeping routine editing
uncluttered while giving editors a single place to inspect and tidy up their private work.

## Conversation starters

- Should the tray focus only on your current **private edits** (as in Design `1C`), or also
  surface recent **shared-draft save history** — and how should that relate to the full
  version history (`STY-188`)?
- Where should "Discard all private edits" live: kept on the bottom bar for quick cleanup,
  or tucked inside the tray to guard against accidental taps on a phone?
- Should selecting an item in the tray jump straight to that item on the page as well as
  offering per-item undo?
- How much save-status detail feels genuinely reassuring versus noisy once quiet private
  saving is already working smoothly?
