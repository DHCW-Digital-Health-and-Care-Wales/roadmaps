# Tag management — UX analysis

- **Date**: 2026-12-30 · **Base**: `b2965dd5e`
- **Question**: how should members of an organisation see, tidy and look after the tags all
  its roadmaps share?
- **Scope**: API mode only. Explores
  [IDA-005](../ideas/IDA-005-rename-retire-and-reinstate-tags.md), with the edges it shares
  with [IDA-009](../ideas/IDA-009-one-click-removal-of-tags-a-save-cannot-keep.md) and
  [IDA-010](../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md). No epic or
  story exists yet: `EPC-026` and `EPC-027` name tag management only as unsplit scope. This
  adds one document and one prototype page, and no application code.
- **Prototypes**: [`tag-management-ux-prototypes.html`](tag-management-ux-analysis/tag-management-ux-prototypes.html).
  Open it in a browser. Every design works, on desktop (1280px) and phone (390px), in light
  and dark, as an Admin, a Product Lead or a Viewer.

## Settled design

On 30 December 2026 the owner chose **7A** and every recommendation under _Decisions needed_.

- **A Tags page of its own**, open to every member: the list on one side, and the chosen tag
  with each roadmap and item that has it on the other. On a phone, the list and then the tag.
  The heading has no introduction under it.
- **Finding a tag**: **Active | Retired**, search, **Show** (all, look alike, no Welsh name, not
  used) and **Sort by**. The two lists line up with each other and end where the search box
  does. Viewers don't get **Show**.
- **Change** uses the form and confirm step of the other shared lists. Any lead may change any
  tag (ADR-019), and is told which other leads it affects.
- **Combine** is in the first release, for admins only. It starts from a tag, or from changing a
  tag's name to one already in use. Leads who try that are told an admin can combine them.
- **Retire** and **Reinstate** work as in the other lists, with no replacement asked for. Tags
  are never deleted.
- **A renamed tag's old name leads to the renamed tag**, so private edits and typed names can't
  bring it back.
- **After the Tags page**, the item form asks "Is this the same as…?" about a near match, and
  loses its **Rename** button.

Combining, and what an old name does, need an ADR-015 amendment before their stories.

## The short version

Nobody can manage tags today. A lead can add one by typing it, and it then stays for good:
no one can fix its spelling everywhere, give it a Welsh name, or stop it being offered.

The choice is a **Tags page of its own** that shows where each tag is used, with the
change and retire steps the other shared lists already have, and a way to combine two tags
that mean the same thing. Design 7A on the prototype page puts those together.

Combining is the part to design first. It's what fixes most of the mess, and the database
isn't ready for it.

## Who needs what

| Who          | What they come to do                                                                                 | How often, and where                                    | Designs that answer it |
| ------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ---------------------- |
| Tenant Admin | Tidy the list: fix typos, combine duplicates, retire old tags, seeing what each change affects first | 15 to 30 minutes a month for all admin work (T2, T4)    | 1–4                    |
| Product Lead | Tag an item with the right existing tag, without leaving the item                                    | While editing, about 30 minutes a week (A1, A8)         | 5                      |
| Product Lead | Fix a name they notice is wrong, knowing whose roadmaps it changes                                   | Now and then                                            | 2, 5A, 6               |
| Product Lead | See which other products share a theme                                                               | Now and then                                            | 1B                     |
| Viewer       | See what a tag covers, with no edit controls in the way (V3)                                         | On demand, often from a link                            | 1B                     |
| Translator   | Fill in missing Welsh names in one sitting. Not a role yet: persona A4 expects one                   | In batches                                              | 2C                     |
| Public       | One name per theme, in their language. The public site shows tags on items                           | They never see this page, but every rename reaches them | All                    |

These come from the accepted personas. None has been checked with real leads or admins.

## What makes tags different from the other lists

- **Anyone who edits can add one**, so the list grows by accident. Categories and
  organisations grow only when an admin decides.
- **There are more of them.** The other lists hold 6 to 14 entries here, and at most 200.
  Tags may reach 10,000 (`CHO-082`), so the page needs search from the start.
- **The usual fault is two tags for one idea**, which renaming can't fix, because two tags
  can't share a name.
- **They sit on items, not roadmaps**, so "used on 4 roadmaps" isn't enough to judge by.

## Journeys and designs

The sample is the seeded DHCW organisation: 100 items on 14 roadmaps, with its 11 tags and 35
planted ones. The planted tags include five look-alike pairs (_Cyber security_ and
_Cybersecurity_), one pair that means the same but looks different (_Welsh language_ and
_Bilingual services_), tags with no Welsh, tags nothing uses, and _Go-live 2026_, which is
gone from the drafts but still public.

| Journey                  | A                                | B                                            | C                                       | Recommended               |
| ------------------------ | -------------------------------- | -------------------------------------------- | --------------------------------------- | ------------------------- |
| 1. Find and understand   | A fourth tab on the lists page   | A page: the list beside one tag's items      | A page that opens on what needs tidying | 1B                        |
| 2. Change a name         | Form, then a step to confirm     | The effect shown beside the fields           | Edit many names in the list             | 2A                        |
| 3. Combine duplicates    | Offered when a new name is taken | Tick tags, then choose which to keep         | Suggested pairs, one at a time          | 3A, and from the tag (7A) |
| 4. Retire and clear out  | Retire, as other lists do        | Retire, and say what to use instead          | Delete unused tags together             | 4A                        |
| 5. Tag an item well      | Rename asks how far it goes      | Typing a near match asks "is this the same?" | Choose from a searchable list           | 5B                        |
| 6. Who may change a name | Any lead, told who it affects    | Leads change only tags they alone use        | Leads suggest, an admin decides         | 6A                        |

The page gives each design's strengths and costs beside it. The reasons for the choices:

1. **1B.** It answers "which items?" before asking anyone to change anything, and it's the
   only design with something for leads and viewers. It also covers much of IDA-010. 1A costs
   the least to build and is the fallback. 1C's counts work better as a filter on 1B, since
   Welsh is optional and a permanent count of gaps would nag.
2. **2A.** The owner chose this for the other three lists (`STY-248` D3). 2B is quicker, but
   only worth it if all four lists change. 2C suits a translator and can wait for one.
3. **3A, and from the tag.** Typing a name already in use has to lead somewhere, so 3A is needed
   whatever else is built. A spelling rule never finds _Bilingual services_ and _Welsh language_,
   so people must also be able to pick any two tags. 7A does that from the tag itself, without
   3B's checkboxes on every row. 3B's strength, combining several at once, is given up.
4. **4A.** It matches `STY-247` and reverses cleanly. 4B's second question is combining under
   another name. 4C needs tags to be deletable, and today they never are.
5. **5B.** It's silent until someone is about to add a duplicate. 5C reopens a choice the
   owner made in `STY-037`, where a tick list lost.
6. **6A.** It's the rule ADR-019 already sets. Naming the other leads adds the care it lacks.
   6B leaves leads able to change very little: in the sample, 2 of the 13 tags on one lead's
   roadmaps.

**One consequence for the item form, whichever design wins.** The form has a _Rename_ button
that swaps the tag on that item alone. Once tags can be renamed everywhere, that word means
two things. 5A asks which; 5B and 5C drop the button, as removing and adding does the same.

## What the system supports

Checked in the code at the base commit, not by building it.

| Need                             | Today                                                                                                                                                              | Gap                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| List every tag                   | `GET /tags` gives active tags on a shared draft, without counts                                                                                                    | A read with counts that includes unused, retired and published-only tags                          |
| Where a tag is used              | Usage reads exist for families, categories and organisations                                                                                                       | One for tags. Showing items (1B) also needs their titles, which organisation usage doesn't return |
| Rename, add Welsh                | The database allows it, and a renamed tag changes on every item and published roadmap without republishing (ADR-015)                                               | A route, with the shipped conflict check                                                          |
| Retire, reinstate                | The column, its history and the refusal to add a retired tag exist                                                                                                 | Two routes, as `STY-244` has                                                                      |
| Combine                          | Nothing                                                                                                                                                            | See below                                                                                         |
| Delete                           | Ruled out: tags are "never deleted" (ADR-015), and the API's database role can't                                                                                   | An ADR-015 change, for 4C only                                                                    |
| Near matches (1C, 3C, 5B)        | Names match on capitals and outer spaces only                                                                                                                      | A rule for "looks alike", in the editor. The prototype's is a sketch                              |
| Follow a rename in private edits | A tag the item already had is kept by its ID. One newly added is held by name until Save (`STY-253`), so a rename in between brings the old name back as a new tag | See below                                                                                         |

**Renaming under someone's private edits.** `STY-253` leaves this to be settled before a rename
ships. Either a private edit remembers which tag was chosen, not only its name, or a renamed
tag's old name keeps leading to it. The second also covers a name typed from memory, and
combining needs the same thing. Usage counts leave out private edits too, and the shipped lists
already say so.

**Combining.** Items in shared drafts can be moved to the kept tag. Published versions can't:
they are saved snapshots that hold each tag's ID and must not be rewritten. So the old tag has
to stay, hidden, and point to the one that replaced it, and everything that reads a tag has to
follow that pointer: the public site, version history, comparisons and private edits. Three
questions follow, for a design record before any story:

- Does combining change the shared drafts, giving each roadmap a new version, or only add the
  pointer and leave the items alone? The second is one write and could be undone.
- Does typing the old name give the kept tag? The owner chose that for a rename, and the same
  rule here would stop the duplicate coming back.
- Does an old version show the old name or the new one?

One question follows from old names leading somewhere: can a new tag, or another rename, ever
take a name that already leads to a different tag?

**Search.** The [global search design](global-search-ux-analysis.md) was settled the same day. It
filters items by tag too, so the two overlap: search answers "which items have this?" with other
filters, and the Tags page answers it before a change. The item links on the Tags page need the
address for each item that search will add. Search links hold IDs, so a renamed tag keeps them
working, but a combined tag's links must follow it to the kept one.

## Decisions needed

| #   | Question                                          | Options                                            | Recommendation                                                                                           |
| --- | ------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1   | Where do tags live?                               | 1A, 1B or 1C                                       | 1B, with 1C's counts as a filter (7A)                                                                    |
| 2   | How is a name changed?                            | 2A, 2B or 2C                                       | 2A                                                                                                       |
| 3   | Is combining in the first release?                | Yes; or rename and retire first, then combine      | Yes. Without it, the most common fault has no fix. If it must wait, ship 3A's message without its button |
| 4   | How do people combine?                            | 3A, 3B, 3C or from the tag (7A)                    | From the tag, plus 3A                                                                                    |
| 5   | Who may combine?                                  | Admins; or anyone who may rename                   | Admins, as it takes a tag away like retiring does. The prototypes work this way                          |
| 6   | How are tags retired?                             | 4A or 4B                                           | 4A                                                                                                       |
| 7   | Can a tag nothing uses be deleted?                | No, retire it; or yes (4C)                         | No, for now                                                                                              |
| 8   | What changes in the item form?                    | 5A, 5B, 5C, or nothing yet                         | 5B, after the Tags page. Decide the Rename button's fate at the same time                                |
| 9   | What may a lead change?                           | 6A, 6B or 6C                                       | 6A                                                                                                       |
| 10  | When a tag is renamed, what does its old name do? | Leads to the renamed tag; or is free for a new one | Leads to it, so a private edit or a habit can't bring the old name back                                  |

## Not yet drawn

- The Welsh interface. The page's English copy is a draft and hasn't had a copy review.
- Loading, failure, expired session and two people changing one tag, all of which follow the
  shipped lists.
- An organisation with hundreds of tags. The sample has 46, and 1B's list scrolls in a box.
- A way to say two look-alikes are different. 1C and 3C have one, but 7A doesn't, so such a pair
  stays under **Look alike** for good. The epic should decide whether that matters.
- What a changed or combined tag's old name does. The prototype forgets it.
- Two tags with the same Welsh name, which `CHO-141` is still to rule on.
- Links from 1B into an item. They're drawn but go nowhere.
- The frames' header and navigation, which are captured from the real app and don't open.

## Checks

The page is built from the editor's own components and compiled styles, inside chrome captured
from the running app in API mode, and compared with the real categories, organisations and item
screens. A script completed 21 tasks on desktop and phone, covering every
design but 1A, whose table the tasks for 2A, 3A and 4A use. Every design loads
without errors, scrolls sideways nowhere and passes axe in both themes. No one outside this
session has tried it.

## Outcome

On 30 December 2026 the owner accepted 7A and the recommended answer to all ten questions, and
asked for the introduction under the heading to go and for the **Show** and **Sort by** lists to
line up and fill the width of the search box. The prototype shows both. Since then it has also
told a lead in 7A which other leads a change affects, which the first version left to 6A.

No epic or story exists yet. The epic will record these answers as its decisions, and an ADR-015
amendment will cover combining and old names.
