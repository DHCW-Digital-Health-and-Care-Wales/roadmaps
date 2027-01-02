# Reviewing a shared draft before publishing

**29 December 2026 · Option B accepted · Editor in API mode · Base `b02e36ed`**

**Give the Product Lead one route from “What changed?” to “Publish this draft”.**
Open the existing comparison of the published version with the latest saved draft.
Let the lead read either version in full, then confirm from the comparison or the full
draft. A lead who spots a problem can go straight back to editing.

[Try the three options and the current flow](review-before-publishing-ux-analysis/options.html).
The prototype uses the [shared NHS Wales App example](roadmap-drafting-and-publishing-ux-sample-world.md)
with two small edits. In B, try **+1 private edit**, open **Review changes**, switch
to **Full draft**, then open confirmation and cancel. Try the same as a Viewer.
The prototype simulates publication locally. It simplifies the shell, history, page
navigation and unrelated editing tools. The walkthrough below uses a different example
that includes a removal.

## Settled design

On 29 December 2026 the owner chose **B**, retaining the navigation styling
introduced by DEF-087 after the original walkthrough.

- **STY-293** makes the comparison between the current publication and latest
  saved draft a review. Start on **Changes**. Let people read **Full draft** or
  **Published version** and return without losing their place. Preserve the
  briefing, comparison modes and shareable versions.
- **Publish this draft…** opens one confirmation from Changes or Full draft for
  permitted publishers. Publish only the reviewed save against the reviewed
  publication. Exclude private edits. Preserve the deliberate earlier-version
  path, recovery and access checks.
- **STY-294** replaces the two competing entry points with **Review changes**
  for publishers, keeps **See what's changed** for other members and retains
  **View published version**. Move **History** to the roadmap tools. Without
  a publication, **Review draft** opens the full saved version.
- After saving, offer review of that exact save. The later STY-311
  decision retires **Save and publish…** in API mode and uses a fixed
  **Review the version you saved** link in the save banner.
- [The top of Review changes](review-changes-header-ux-analysis.md#settled-design) sets the
  order of the controls and what stays on screen. It renames **Full draft** to **Latest
  draft** and has the confirmation repeat the briefing's summary (STY-303, STY-304).
- Navigation uses underlined links and visible keyboard focus. Opening a panel
  or confirmation and carrying out an action use buttons.

[Automatic refresh](automatic-editor-refresh.md#settled-design) extends this
design in STY-300. If a co-lead saves during an established review, the lead
can publish the reviewed save directly. The separate earlier-version route
still applies to an intentional rollback from History.

## Walkthrough before DEF-087

I walked the NHS Wales App example in the built editor in Chromium at 1280 and 375 px,
using the test API. I opened the comparison, returned to the draft, opened the saved
version and reached confirmation. I stopped before publishing. These are observations
about the interface and hypotheses to test with [Product Leads](../backlog/personas/product-lead.md).

**Six items before. Six items afterwards. One has disappeared.** In the
[test example](../../apps/editor/tests/e2e/api/fixtures/fake-api/seed.ts),
“Message your practice” goes away and “Share data from wearable devices” appears.
“Proxy access for carers” moves from Later to Next. The GP booking item and product
details change too. The latest save note mentions reminder wording. A careful lead
reading the whole draft can see the new item but has to remember the missing one.

The blue strip uses two rows of controls on a phone. The main problem persists on
desktop, where they fit on one row.

| Control today          | Where it leads                                                         | Where the lead gets stuck                                                                                                                                   |
| ---------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| See what's changed     | The right comparison, with a briefing and five changes in this example | No way to continue to confirmation. Both **Stop comparing** and **Back to shared draft** return to the draft on this route.                                 |
| View published version | The complete version currently published                               | Useful for checking the public baseline, even with no intention to publish.                                                                                 |
| History                | A panel for browsing saved versions                                    | Looks like a navigation link in the strip. Its purpose applies to every state of the roadmap.                                                               |
| Publish latest         | A button-styled link to **Latest draft**, stamped **Read only**        | The label sounds consequential. The destination gives no immediate indication of the removal. **Compare with…** asks the lead to choose the baseline again. |

Starting with **See what's changed** takes five activations to publish, including the
return to the draft and the visit to **Latest draft**. Starting with **Publish latest**
takes three and skips the comparison. The proposed route takes three including review
and confirmation. These counts exclude reading and optional exploration.

## How the review should work

### On the shared draft

> **Unpublished draft changes**
>
> The public site shows the version published on 10 December.
> You can publish after reviewing the changes.
>
> **Review changes** · [View published version](#reading-either-version)

Use the existing blue strip. Make **Review changes** the first underlined link. Keep **View published version** as the quieter text
link. Put **History** beside the other roadmap tools in every state. Keep it visible
on desktop and put it in **More** if space runs out on a phone. A read-only member must
still be able to find it, even where the header currently shows only Refresh.

Readers without permission to publish get **See what's changed** and the published
version link. Omit the sentence about publishing and all publish buttons for them.
When private edits are visible on the draft, retain **Unpublished changes** and say
“You can see your private edits here. They won’t be included when you review or
publish the shared draft.” Keep **Save to shared draft** in its existing bar.

### On the comparison

1. Head this journey **Review changes**. Show the roadmap name, **Published version**
   and **Latest draft**, their save times, authors and notes. Show the net difference
   between the two, including co-leads' contributions. Edits undone before the latest
   save belong in History. This matters after a rollback too, when both versions may
   predate the act of publishing.
2. Put the existing **Briefing** near the top. Name removals in the summary when
   practical, for example “Removed from Now · Message your practice”. Give each
   removal a jump link in the full briefing. Keep **Marked up**, **Before and after**,
   the remembered preference, change navigation and collapsed unchanged items. No
   extra summary tab or mandatory scroll to the end.
3. Give each version a link to its full page. Put **Publish this draft…** beside the
   candidate on desktop and after the briefing on a phone. Repeat the action at the
   end of a long review, beside **Back to shared draft**. Keep the pinned controls for
   reading and moving between changes. A permanent publish bar would compete with
   them on a small screen.
4. Keep **Copy link** tied to the pair. Use one **Back to shared draft** on this route.
   Keep **Stop comparing** where it returns to a different destination, such as a saved
   version. **Compare with…** is secondary. Choosing a different baseline takes the
   reader out of publication review.

### Reading either version

**View full draft** opens the precise save under review, including unchanged items in
their final order. Keep the existing read-only frame and shareable address. It shows
saved content in the editor, so avoid calling it a public-site preview. Explain
**Read only** if needed with “To make changes, go back to the shared draft.” **Back to changes**
restores the pair, view, expanded sections, scroll position and keyboard focus.
The full draft offers the same confirmation as the comparison. The currently published
version offers a way back and no publish action.

### Confirming once

Use the existing confirmation dialog. The opening button **Publish this draft…** signals
there is another step. The final **Publish draft** button performs the write. Give
**Cancel** initial focus and return the lead to the opening control on cancellation.
Keep the body scrollable with actions in reach.

> **Publish this draft of NHS Wales App?**
>
> Saved on 14 December at 09:35 by Carys Evans · 6 public items
>
> At its next update, the public site will replace the version published on 10 December
> with this draft.
>
> **Publish draft** · Cancel

Keep the full save note and the year in real dates. Show the date the public will see
as **Last updated** if it changes alongside other edits. The comparison only calls
out that date when it is the sole difference. Surface zero public items and any private
edits together when applicable. Offer **Return to draft to save** without carrying
forward an intention to publish. Avoid another comparison or a second dialog inside
confirmation.

On success announce it once, identify the published save, and offer **Back to shared
draft**. Remove the publish action. Clear the unpublished cue only if that version is
still the latest. Preserve private edits. Avoid promising the public site has refreshed.

### Links and buttons

Use links for destinations people might bookmark or open separately. Use buttons for
panels, view switches, opening a dialog and confirming a change. Keep the visible label
at the start of each accessible name. The publish trigger can add the save time there.
Try these labels at 375 px in both languages. The Welsh is proposed copy for review.

| English                | Welsh                        | Control                            |
| ---------------------- | ---------------------------- | ---------------------------------- |
| Review changes         | Adolygu'r newidiadau         | First underlined link on the draft |
| View published version | Gweld y fersiwn a gyhoeddwyd | Text link                          |
| History                | Hanes                        | Button opening the version panel   |
| View full draft        | Gweld y drafft cyfan         | Text link on the comparison        |
| Publish this draft…    | Cyhoeddi'r drafft hwn…       | Button opening confirmation        |
| Publish draft          | Cyhoeddi'r drafft            | Primary button in the dialog       |
| Cancel                 | Canslo                       | Secondary button in the dialog     |

## Where the route changes

| Circumstance                               | Recommended behaviour                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First publication or currently unpublished | **Review draft** opens the full saved version. There is no current publication to compare against. Keep one confirmation.                                                                                                                                                                                              |
| Up to date                                 | Quiet published line, **View published version** and access to **History**. No publication review prompt.                                                                                                                                                                                                              |
| Identical content in two distinct saves    | Say the content is the same. De-emphasise publication, explain that publishing would change which save is public. If only **Last updated** changes, show both dates.                                                                                                                                                   |
| A co-lead saves a newer draft              | Keep the reviewed version fixed. Offer **Review latest draft**. STY-300 adds a dismissible footer and keeps the reviewed save publishable in place with an explicit explanation.                                                                                                                                       |
| A co-lead changes or ends publication      | Recheck the baseline. If the candidate is already public, say so. Otherwise show what changed and offer a fresh review against the new baseline or the unpublished route.                                                                                                                                              |
| History, rollback or an arbitrary pair     | Keep history rows for navigation. Select one saved version for **Publish this version…** with the earlier-version warning. The shared draft stays intact. Keep **Unpublish roadmap** in **More**.                                                                                                                      |
| Comparison fails                           | Name the unreadable version and offer retry. Allow a readable candidate to be inspected in full. Never present a partial comparison as complete.                                                                                                                                                                       |
| Just saved                                 | Point the post-save **Publish now…** shortcut to review of that exact save, labelled **Review changes** or **Review draft** as appropriate (becoming fixed **Review the version you saved** in STY-311). STY-311 retires the combined action. A comparison of two saved versions cannot include pending private edits. |

## What the editor can reuse

The [comparison](compare-versions-ux-analysis.md#settled-design) already has both
saved versions, the briefing, the language-specific changes and narrow-screen layouts.
The [publication workflow](snapshots-and-publication-ux-analysis.md#settled-design)
already has [confirmation and recovery](../../apps/editor/src/features/roadmaps/editing/use-snapshot-publication-review.ts).
Use the selected version and the publication seen in review as the two inputs to the
existing guarded write. Preserve permission, private-edit, session and conflict checks.
No new publication API or public data format is needed.

The important constraint is direction. [Comparison orders by save revision](../../apps/editor/src/domain/roadmap/compare-versions.ts).
When reverting, the proposed replacement can be on the left. For an ordinary comparison,
start review only after verifying the current publication and latest draft.
STY-300 D8 also allows review from a confirmed save banner. Verify the current
publication and that exact save, even if another save arrived before the click.
A copied link to the same older pair stays read-only. Once review starts, a
later draft save alone leaves it publishable. Never infer the target from
the right-hand column or a page title. Recheck when opening
confirmation and retain the server's publication guard. An old link must keep showing
the original pair.

This revisits STY-218 D2, STY-278 S11 and the
[post-save shortcut](scratch-and-draft-save-ux-analysis.md#settled-design).
The Outcome records the superseding decisions.

The original **Save and publish…** shortcut could silently include a later
co-lead save. STY-311 retires the shortcut, keeping **Save to shared draft**
and the banner link to review that exact save. STY-300 lets the lead finish
that review even if someone else saves before the link opens.

## Options and recommendation

| Option                                             | Best case                                                | Cost                                                                                                                              |
| -------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| A. Full draft first, with a direct comparison link | Proofreading a new roadmap as a whole                    | A missing item still takes a deliberate extra step to find.                                                                       |
| **B. Comparison first, full draft on request**     | **Reviewing a co-lead's work or several saves together** | Needs a clear way back from each full version and careful handling of stale comparisons.                                          |
| C. Expand the summary inside the editor            | Quickly checking a small change without leaving the page | Mixes the saved comparison with a possibly different editable draft. Detailed review pushes the editing controls down on a phone. |

**Choose B for an already published roadmap and A for first publication.** The important
test is whether the lead can spot what will disappear and confidently say which version
will replace the public one. Try the six-item example without mentioning the removal.
Then add a private edit and have a co-lead save while the reviewer is reading. Check
what the lead expects to go public before pressing the final button. Repeat on a phone
and in Welsh, including a viewer who just wants to read.

## Decisions needed

| Decision                                                 | Recommendation                                                                                                     |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Does viewing the exact pair count as publication review? | Yes. Allow confirmation there and make the full draft optional.                                                    |
| How prominent should publishing be on the draft?         | One **Review changes** link and a sentence explaining publication follows. Test whether leads can find it unaided. |
| Should saving provide a faster route past review?        | Use the post-save banner to review the exact save. STY-311 removes the combined action.                            |

## Outcome

On 29 December 2026 the owner accepted Option B and explicitly kept DEF-087's
distinction between navigation and actions. EPC-027 records review and confirmation
in STY-293 D1–D3, followed by entry points and shortcuts in STY-294 D1–D3.
The prototype illustrates the choices. The settled design and story decisions
govern delivery.

On 30 December the owner chose to retire the combined action in STY-311 D1,
superseding that part of STY-294 D2. See the [automatic refresh decisions](automatic-editor-refresh.md#outcome).
