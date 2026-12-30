# Tag management — UX analysis

- **Date**: 2026-12-30 · **Base**: `b2965dd5e`
- **Question**: how should members see, tidy and look after the tags all their roadmaps share?
  "Organisation" here means everyone who shares the editor, such as DHCW. The shared list of the
  same name holds the bodies that work is for.
- **Scope**: API mode only. Explores
  [IDA-005](../ideas/IDA-005-rename-retire-and-reinstate-tags.md), with the edges it shares
  with [IDA-009](../ideas/IDA-009-one-click-removal-of-tags-a-save-cannot-keep.md) and
  [IDA-010](../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md).
- **Prototypes**: [`tag-management-ux-prototypes.html`](tag-management-ux-analysis/tag-management-ux-prototypes.html).
  Open it in a browser. Every design works, on desktop (1280px) and phone (390px), in light
  and dark, as an Admin, a Product Lead or a Viewer.

## Settled design

On 30 December 2026 the owner chose **7A** and every recommendation under _Decisions needed_.

- **A Tags page of its own**, open to every member: the list on one side, and the chosen tag
  with each roadmap and item that has it on the other. On a phone, the list and then the tag.
  The heading has no introduction under it.
- **Finding a tag**: **Active | Retired**, search, **Show** (all, look alike, no Welsh name, not
  used) and **Sort by** (most used, least used, A to Z). The **Show** and **Sort by** boxes line
  up with each other and end where the search box does. Viewers don't get **Show**. A tag left
  only in published versions says so in place of its count.
- **Change** uses the form and confirm step of the other shared lists. Any lead may change any
  tag (ADR-019), and is told which other leads it affects.
- **Combine** is in the first release, for admins only. It starts from a tag, or from changing a
  tag's name to one already in use. Leads who try that are told an admin can combine them.
- **Retire** and **Reinstate** are for admins only and work as in the other lists, with no
  replacement asked for. Tags are never deleted.
- **A renamed tag's old name leads to the renamed tag**, so private edits and typed names can't
  bring it back.
- **After the Tags page**, the item form asks "Is this the same as…?" about a near match, on **Add**
  and on **Done**, and loses its **Rename** button. It must stop offering retired tags sooner, when
  **Retire** ships.

Combining, and what an old name does, need an ADR-015 amendment before their stories. No rename
ships before old names lead on (`STY-253`). ADR-019's `lists:edit` must also say that it covers
combining. _Open questions for the epic_ lists what is still to settle.

## The short version

Nobody can manage tags today. A lead can add one by typing it, and it then stays for good:
no one can fix its spelling everywhere, give it a Welsh name, or stop it being added again.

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

- **Anyone who edits can add one**, so the list grows by accident. The other lists grow only when an admin decides.
- **There can be far more of them**: up to 10,000 (`CHO-082`), against 200 in each other list.
  The page needs search from the start.
- **The fault to expect is two tags for one idea**, since anyone can type a new one. Renaming
  can't fix it, because two tags can't share a name. IDA-005 raised it; nobody has yet counted
  how often it happens.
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

**One consequence for the item form.** It has a _Rename_ button that swaps the tag on that item
alone. Once tags can be renamed everywhere, that word means two things. So 5B drops the button,
as removing and adding does the same.

## What the system supports

Checked in the code at the base commit, not by building it.

| Need                             | Today                                                                                                                                                              | Gap                                                                                                                                                                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List every tag                   | `GET /tags` gives active tags on a shared draft, without counts                                                                                                    | A read with counts that includes unused, retired and published-only tags, open to every member                                                                                                                                                           |
| Where a tag is used              | Usage reads exist for families, categories and organisations                                                                                                       | One for tags. The others need `lists:edit` and leave out retired roadmaps. This one must be open to every member, and only some may see a retired roadmap (ADR-019). Showing items (1B) also needs their titles, which organisation usage doesn't return |
| Rename, add Welsh                | The database allows it, and a renamed tag changes on every item and published roadmap without republishing (ADR-015)                                               | A route, with the shipped conflict check                                                                                                                                                                                                                 |
| Retire, reinstate                | The column, its history and the refusal to add a retired tag exist                                                                                                 | Two routes, as `STY-244` has, and a change to the item form: see below                                                                                                                                                                                   |
| Combine                          | Nothing                                                                                                                                                            | See below                                                                                                                                                                                                                                                |
| Delete                           | Ruled out: tags are "never deleted" (ADR-015), and the API's database role can't                                                                                   | An ADR-015 change, for 4C only                                                                                                                                                                                                                           |
| Near matches (1C, 3C, 5B)        | Names match whatever their capitals or extra spaces, and in no other way                                                                                           | A rule for "looks alike", in the editor. The prototype's is a sketch                                                                                                                                                                                     |
| Follow a rename in private edits | A tag the item already had is kept by its ID. One newly added is held by name until Save (`STY-253`), so a rename in between brings the old name back as a new tag | See below                                                                                                                                                                                                                                                |

**Renaming under someone's private edits.** `STY-253` left this to be settled before a rename
ships. The owner chose that a renamed tag's old name keeps leading to it, over having private
edits remember which tag was chosen. That also covers a name typed from memory. Usage counts
leave out private edits too, and the shipped lists already say so.

**Retiring under someone's private edits.** If a lead has added a tag but not saved, and an admin
retires it, the lead's Save is refused and names the tag. The lead must then open each item to
take it off. No one can retire a tag today, so this page makes that possible for the first time.
IDA-009 would remove them in one click.

**Retired tags in the item form.** The form suggests tags from the roadmap's other items by name,
and an item's tags don't say whether they are retired. So once a tag is retired, a lead could
still pick it from those suggestions and learn of it only when Save is refused. The form must
stop offering retired tags, while items that have one keep it, **before** or with **Retire**. It
can't wait for 5B.

**Combining.** Items in shared drafts can be moved to the kept tag. Published versions can't:
they are saved snapshots that hold each tag's ID and must not be rewritten. So the old tag has
to stay, hidden, and point to the one that replaced it, and the public site, shared drafts and private edits have to follow that pointer. Whether saved
versions and comparisons do is an open question below. A search link that holds a combined tag's
ID should follow it too.

**Search.** The [global search design](global-search-ux-analysis.md) was settled the same day. It
filters items by tag too, so the two overlap: search answers "which items have this?" with other
filters, and the Tags page answers it before a change. The item links on the Tags page need the
address for each item that search will add.

## Decisions needed

| #   | Question                                          | Options                                            | Recommendation                                                                                           |
| --- | ------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1   | Where do tags live?                               | 1A, 1B or 1C                                       | 1B, with 1C's counts as a filter (7A)                                                                    |
| 2   | How is a name changed?                            | 2A, 2B or 2C                                       | 2A                                                                                                       |
| 3   | Is combining in the first release?                | Yes; or rename and retire first, then combine      | Yes. Without it, two tags for one idea has no fix. If it must wait, ship 3A's message without its button |
| 4   | How do people combine?                            | 3A, 3B, 3C or from the tag (7A)                    | From the tag, plus 3A                                                                                    |
| 5   | Who may combine?                                  | Admins; or anyone who may rename                   | Admins, as it takes a tag away like retiring does. The prototypes work this way                          |
| 6   | How are tags retired?                             | 4A or 4B                                           | 4A                                                                                                       |
| 7   | Can a tag nothing uses be deleted?                | No, retire it; or yes (4C)                         | No, for now                                                                                              |
| 8   | What changes in the item form?                    | 5A, 5B, 5C, or nothing yet                         | 5B, after the Tags page. It drops the item's **Rename** button                                           |
| 9   | What may a lead change?                           | 6A, 6B or 6C                                       | 6A                                                                                                       |
| 10  | When a tag is renamed, what does its old name do? | Leads to the renamed tag; or is free for a new one | Leads to it, so a private edit or a habit can't bring the old name back                                  |

## Open questions for the epic

Combining and old names, for the ADR-015 amendment:

- Does combining change the shared drafts, giving each roadmap a new version, or only add the
  pointer and leave the items alone? The second is one write and could be undone.
- Does typing a combined tag's old name give the kept tag, as the owner chose for a rename? That
  would stop the duplicate coming back.
- Can another tag be renamed to a name that already leads somewhere? Can a tag take its own old
  name back?
- Saved versions show today's names (`STY-192` D8), and `STY-283` holds the work to show the old
  ones. Does a combined tag follow the same rule, so that old versions show the kept tag?
  `STY-283` would then have to replay it.
- Does a combined tag still count towards the limit of 10,000, as a retired one does (ADR-015)?

The page:

- Should IDA-009 ship with retiring?
- What does the page say about a tag that only a retired roadmap has? The shipped usage reads
  leave retired roadmaps out, which would show it as **Not used**. That is the safe default, as
  most members can't see those roadmaps, but an admin may want to know before retiring it.
- Can someone say two look-alikes are different? 1C and 3C allow it, but 7A doesn't, so such a
  pair stays under **Look alike** for good.
- Should an admin see how much of that limit is used?
- Should each tag have its own address, so that a colleague can be sent to it?
- Can an admin add a tag here, with its Welsh name, before any item uses it? Today a tag nothing
  uses isn't suggested on items.
- When the kept tag has no Welsh name and the other does, should the Welsh name carry over? The
  prototype warns that it goes.

## Not yet drawn

- The Welsh interface. The page's English copy is a draft and hasn't had a copy review.
- Loading, failure, expired session and two people changing one tag, all of which follow the
  shipped lists.
- An organisation with hundreds of tags. The sample has 46, and 1B's list scrolls in a box.
- What a changed or combined tag's old name does. The prototype forgets it.
- Two tags with the same Welsh name, which `CHO-141` is still to rule on.
- Links from 1B into an item. They're drawn but go nowhere.
- The frames' header and navigation, which are captured from the real app and don't open.

## Checks

The page is built from the editor's own components and compiled styles, inside chrome captured
from the running app in API mode, and compared with the real categories, organisations and item
screens. A script completed 33 tasks on desktop and phone, covering every design but 1A,
whose table the tasks for 2A, 3A and 4A use. Another checked that each design offers each role
only what it may do. Every design loads without errors, scrolls sideways nowhere and passes axe
in both themes. No lead, admin or viewer has tried it.

## Outcome

On 30 December 2026 the owner accepted 7A and the recommended answer to all ten questions, and
asked for the introduction under the heading to go and for the **Show** and **Sort by** lists to
line up and fill the width of the search box. The prototype shows both. Review then added two
things to the chosen designs: 7A tells a lead which other leads a change affects, as 6A does, and
5B keeps a typed tag when **Done** is pressed.

No epic or story exists yet. The epic will record these answers as its decisions, and
amendments to ADR-015 and ADR-019 will cover combining and old names.
