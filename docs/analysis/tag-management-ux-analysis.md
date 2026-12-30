# Tag management across one organisation

[Open the interactive comparison](tag-management-ux-analysis/options.html) in a browser from this checkout.
Choose a journey and compare A, B and C. **Desktop** fits a 1,280 px editor on your
phone. Choose a zoom percentage and swipe sideways for a closer look. **Phone**
narrows the editor on a larger screen. Tap the selected view again to return to
your device width. **Dark** changes the theme. **Reset**, changing role or switching examples
starts again. The fragments `#1A` to `#5C` open individual examples.

This is design exploration for the API editor, 30 December 2026. No product decision,
epic or story follows from opening a prototype. The examples simulate changes in memory.
The surrounding editor navigation, other list tabs, language and account controls are
visual context. The UI is in English with example Welsh content awaiting language review.

## What already exists

**Two live epics already reserve the work.** [EPC-027](../backlog/EPC-027-editor-roadmap-editing-on-the-api/README.md#owner-decisions-waiting)
asks for UX prototypes and a later story split for Admin tag management.
[EPC-026](../backlog/EPC-026-roadmaps-lists-and-versioned-api/README.md#owner-decisions-waiting)
reserves tag rename, retirement and reinstatement on the API. Neither has a dedicated
story yet. This comparison covers the design exploration. Whether later stories fit
those epics or warrant their own is for the owner after narrowing the design.

The related idea is
[IDA-005, rename, retire and reinstate](../ideas/IDA-005-rename-retire-and-reinstate-tags.md).
[IDA-010, cross-product discovery](../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md)
and [IDA-009, blocked saves](../ideas/IDA-009-one-click-removal-of-tags-a-save-cannot-keep.md)
describe adjacent needs. None has been promoted. STY-283 concerns names in history.
CHO-141 asks whether two tags may display the same name in Welsh, including when
one uses its English fallback. The examples check English collisions only.

The archived work covers [editing tags on an item](item-tags-ux-analysis.md#outcome),
matching or creating a tag (STY-144), and suggestions (STY-252 and STY-253).
An organisation can have **10,000 names including retired and unused ones**.
The [suggestions query](../../apps/api/src/roadmaps_api/repositories/lists.py)
only returns active tags used in shared drafts of current roadmaps. Using it as an
inventory would hide exactly the names an Admin needs when tidying up.

## Whose problem is it?

These are hypotheses from the personas and the three ideas. We have no observation
of staff using these designs yet. The examples reuse the
[sample cast](roadmap-drafting-and-publishing-ux-sample-world.md#cast-people) with
a smaller, fictional set of products and tags.

- **[Gareth, Tenant Admin](../backlog/personas/tenant-admin.md)** sees two spellings.
  He needs to know whether they mean the same thing, who uses each, whether either
  is public and what he can undo. Removing a name from new choices may be sufficient.
- **[Carys, Product Lead](../backlog/personas/product-lead.md)** wants to reuse a name,
  add its Welsh wording or correct one item quickly. A spelling fix can affect another
  Lead’s publication. She needs to know where that boundary lies before committing.
  A colleague retiring a tag should never cost her the rest of a morning’s edits.
- **[Huw, Viewer](../backlog/personas/viewer.md)** needs evidence for a meeting.
  He wants to find work on a theme, separate plans from public commitments and know
  whom to contact. Editing controls would distract him.
- **[A public reader](../backlog/personas/public-reader.md)** might see different words
  on the same published item tomorrow. A shared rename can do that. Replacing the
  tag on a draft item requires publication. No public search or public UI is proposed here.

## Five comparisons to try

### 1. Find, add and maintain a name

Search for **papur**. Paper records has zero draft uses and two published uses.
Open the name, then retire and reinstate it. Try adding **Text messages** while
it is retired. Switch from Gareth to Carys to Huw and check what each can do.

| Option                                                            | Useful when                                                                   | What to watch for                                                                        |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [1A · Tags page](tag-management-ux-analysis/options.html#1A)      | Anyone can search English or Welsh and see active and retired names together. | Another navigation entry. A large list needs filtering and paging.                       |
| [1B · Shared lists](tag-management-ux-analysis/options.html#1B)   | Admins already know the other lists and their active and retired views.       | A fourth tab crowds phones. Leads may assume the usual read-only list rules.             |
| [1C · Review by task](tag-management-ux-analysis/options.html#1C) | A planned tidy-up starts with unused names or missing Welsh.                  | Groups overlap. An untranslated tag is a prompt for review, never a reason to retire it. |

All three let an Admin retire an in-use tag with confirmation. Reinstating restores
eligibility. An unused active name can be matched by typing it, but only draft usage
puts it in suggestions. Test whether adding a name in advance is worth offering if
people expect to see it immediately in the picker.

### 2. Understand where a tag is used

Look for **Hospital letters in Welsh**. Check the version and assigned leads.
Then find **Choose a language for reminders**, which has no published use.
The version links open a read-only excerpt so the comparison stays on the page.

| Option                                                          | Strength                                                                                            | Cost                                                                                |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [2A · By item](tag-management-ux-analysis/options.html#2A)      | See the work and distinguish both versions at the point of use.                                     | Long lists repeat products.                                                         |
| [2B · By roadmap](tag-management-ux-analysis/options.html#2B)   | Find the team to contact, starting with what is published.                                          | Draft-only work is easy to miss until the filter changes.                           |
| [2C · Combine tags](tag-management-ux-analysis/options.html#2C) | Add Accessibility and choose Match all to narrow to one item. Both must appear in the same version. | Useful for discovery, adds query complexity and needs a searchable picker at scale. |

Count each item and roadmap once in the combined total, with separate overlapping draft
and publication counts. Look only at current roadmaps, their shared drafts and the
versions currently published. “Unused” here excludes earlier versions, retired roadmaps
and private work. It never means that a name is safe to delete.

### 3. Correct a name or change one item

Give **Medicines** the Welsh name **Meddyginiaethau**. One affected product belongs to
another Lead. Try renaming it to **Patients**, then try a colleague’s competing change.

| Option                                                               | Strength                                                                                                                                    | Cost                                                                                |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [3A · Review in a panel](tag-management-ux-analysis/options.html#3A) | The [shared lists pattern](shared-lists-ux-analysis.md#settled-design) shows both names and impact before saving. Simulate a conflict here. | An extra step even for a small correction.                                          |
| [3B · Edit in place](tag-management-ux-analysis/options.html#3B)     | Compare the preview with usage while typing.                                                                                                | One press changes public wording. Check whether the scope is understood on a phone. |
| [3C · Start on an item](tag-management-ux-analysis/options.html#3C)  | Try a private replacement and a shared rename from the same starting point.                                                                 | Puts a far-reaching action beside a routine item edit.                              |

The current public read resolves names when read. The generated site shows a changed
name after its next update without a fresh publication. Saved versions, comparisons and
item history also display today’s names under the [current design](compare-versions-ux-analysis.md#settled-design).
An English change can also change what Welsh readers see when Welsh is blank.

### 4. Decide whether two names mean the same thing

Compare **Patient safety work** with **Patient safety**. Check for allergies already has
both. On the NHS Wales App only the publication still uses the former name.

| Option                                                          | Changes now                                                                                       | What remains                                                                               |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [4A · Retire only](tag-management-ux-analysis/options.html#4A)  | Stop new uses. Reinstatement reverses that decision.                                              | Both names remain on existing work.                                                        |
| [4B · By roadmap](tag-management-ux-analysis/options.html#4B)   | Review and save each affected draft separately, skipping unrelated meanings.                      | More work and potentially partial progress. Retirement after all replacements is separate. |
| [4C · Merge drafts](tag-management-ux-analysis/options.html#4C) | Experimental Admin action to replace across drafts, keep one copy per item and retire the source. | A wrong choice changes several teams’ work. Reinstatement cannot reverse those edits.      |

None rewrites published items. Each updated draft needs its own publication for
replacements to go public. A similar spelling alone cannot establish that two tags
are interchangeable.

### 5. Finish a save after a tag is refused

This separate example places DHCW at its limit. A new **Appointment alerts** tag
cannot be added. **Text messages** was retired while Carys was editing. One item can
keep it, the other cannot add it. Change the save note before trying each fix.

| Option                                                             | Strength                                                    | Cost                                                             |
| ------------------------------------------------------------------ | ----------------------------------------------------------- | ---------------------------------------------------------------- |
| [5A · Per item](tag-management-ux-analysis/options.html#5A)        | Review each addition in context.                            | Repeated decisions across a long edit.                           |
| [5B · Review together](tag-management-ux-analysis/options.html#5B) | Remove or replace each refused addition in a single review. | Needs clear defaults and a way back.                             |
| [5C · Remove and undo](tag-management-ux-analysis/options.html#5C) | Fast when all the additions can go.                         | People may miss a useful replacement or undo more than intended. |

Each route preserves other edits and waits for an explicit save. No route publishes.
If no edits remain after recovery, return to the saved state without writing an empty save.
That case is outside the sample.

## What the system can support

- [ADR-019](../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md#binding-rules)
  gives members read access, Leads and Admins the right to add and rename tenant tags
  independently of assignment, and Admins the right to retire and reinstate. Changing
  items still requires roadmap edit rights. A merge needs an explicit authority decision.
- The [tag service](../../apps/api/src/roadmaps_api/services/tags.py) can match or add.
  Matching an active English name does not update its Welsh name. A retired name is
  reserved. The examples reject duplicate English names. Merging is a separate action.
  Production needs authoritative validation and concurrency checks, including changed
  usage between review and confirmation. The examples use simple local comparisons.
- A complete inventory, usage and item lookup, rename, retirement and reinstatement
  need API support. Follow the [list usage reads](../../apps/api/src/roadmaps_api/repositories/list_usage.py)
  for publication pins. Never expose private edits, hidden roadmap details or
  cross-tenant counts. Test paging, long labels, stale results and failed reads with
  realistic volumes. A failed read must never look like zero usage.
- Under [ADR-015](../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md#binding-rules)
  tag history lives in change summaries. A merge would need attributed draft saves,
  conflict handling, a recovery policy and a rule for later restores. A rename alone
  needs no item rewrite.
- Existing resolved references can retain identity. A newly selected or typed name may
  still be [resolved on save](../../apps/editor/src/features/roadmaps/editing/scratch-sync/save.ts).
  Carry the chosen ID through private edits, recheck stale names and avoid recreating
  the old spelling silently. Exclude retired tags from local suggestions too.
  Narrow cleanup to refused additions on items being saved, preserving existing uses,
  removed items’ dormant edits and the save note. Test another tab and another Lead.

## Recommendation

Start the next design conversation with **1A + 2A + 3A + 4A + 5B**. Put the useful
filters from 1C on the Tags page. Give every member a route from a name to its uses.
Keep global changes in that page’s review panel and item edits local. Test 4B with
teams who actually need to consolidate before considering 4C.

In a short walkthrough, ask each person to predict the result **before** they press
the last button. Can Huw identify a draft-only promise? Can Carys say whose published
wording will change? Can Gareth explain why retirement frees no space and which changes
reinstatement can undo? Those answers matter more than a preferred layout.

## Decisions needed

| Question                              | Suggested starting point                                                                                               |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Where do staff look first?            | Dedicated Tags page with task filters. Compare with Shared lists on a phone.                                           |
| How much discovery belongs here?      | A single tag with version-specific item results and leads. Test multi-tag discovery separately.                        |
| Should people add names in advance?   | Keep creation on items unless advance bilingual preparation proves useful.                                             |
| Should Welsh display names be unique? | Consider English fallback as well as explicit Welsh translations alongside CHO-141. Try “Cleifion” on Medicines in 3A. |
| Where should shared names change?     | Review English and optional Welsh together with impact, even for a Welsh-only change.                                  |
| How far should duplicate cleanup go?  | Retire and reinstate first. Establish demand, authority and recovery before bulk replacement.                          |
| How should a blocked save recover?    | Review affected additions together and save explicitly. Compare speed and errors with immediate removal and undo.      |
