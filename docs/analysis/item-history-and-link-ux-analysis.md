# History and a link on every item — UX analysis

**31 December 2026 · Pass 1 · Waiting for the owner's choice · Base `57b15a37c`**

[Open the design options](item-history-and-link-ux-analysis/item-history-and-link-ux-prototypes.html):
four arrangements, and the page as it is today, side by side. They work at desktop, tablet and
phone sizes, in **Cards** and **Compact**, in English and Welsh, light and dark, as someone who
can edit and as a Viewer.

**Where do an item's History and its link go on a roadmap's own page?** `STY-316` adds both, in
API mode. The owner has already decided that the link is an icon without words, that Viewers have
**History** too, and that so do the product details (`STY-316` D1, D5, D6).

## Who uses them

| Who                                                 | What they want                                        | What matters                                           |
| --------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------ |
| [Product Lead](../backlog/personas/product-lead.md) | "Who changed this, and why?" "Here's the one I mean." | Moving and editing stay as easy as now, phone included |
| [Viewer](../backlog/personas/viewer.md)             | "When did this move?" "I'll send this to the team."   | Seeing both on a page that has no other item controls  |

Neither control changes anything, and neither is used as often as **Move** or **Edit**. So they
should be easy to find without crowding the title.

## The arrangements

| Design                        | On a card                                      | On a row                                                                                   |
| ----------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **A** Corner and row's end    | Both in the top corner                         | Both at the end, before **Move** and **Edit**; on an editor's phone, inside the opened row |
| **B** With Move, Edit, Remove | All five at the foot, looking alike            | All four at the end, at every width                                                        |
| **C** One menu                | A **…** button in the corner, with both inside | The same button at the end                                                                 |
| **D** Link by the title       | Link after the title, **History** at the foot  | Link after the title, **History** inside the opened row                                    |

`STY-316` Q1 first offered A, B and C; the mock-ups add D. **C reverses D1**: the link becomes a menu
choice with words, with no icon of its own on the page.

These are the same in all four:

- The product details' **History** is at the foot of the opened details, beside **Edit**, as on a
  saved version (bordered, in B). A Viewer sees it alone.
- A copied link shows a tick for four seconds and "Link copied", which a screen reader hears too.
- Where the browser refuses to copy, a dialog shows the address, selected, to copy by hand.
- **History** opens the panel saved versions already use.
- An item not saved yet has neither. One removed privately keeps both until the removal is saved.

## What the mock-ups showed

**Room for the title is what separates them.** This is the width left for the title, and for the
description beside it on wider screens, in an unchanged row, in English. D's link icon takes
36 px of it: the wider figures leave that out, and on a phone it shares the title's last line.

| Who and where     | Today  | A      | B      | C      | D      |
| ----------------- | ------ | ------ | ------ | ------ | ------ |
| Can edit, 320 px  | 154 px | 154 px | 74 px  | 114 px | 154 px |
| Can edit, 375 px  | 209 px | 209 px | 129 px | 169 px | 209 px |
| Can edit, 768 px  | 458 px | 386 px | 378 px | 418 px | 422 px |
| Can edit, 1280 px | 714 px | 586 px | 578 px | 674 px | 678 px |
| Viewer, 320 px    | 234 px | 162 px | 154 px | 194 px | 234 px |
| Viewer, 375 px    | 289 px | 217 px | 209 px | 249 px | 289 px |

- **B doesn't fit a small phone.** At 320 px, "appointments" runs under the buttons and the
  "Changed" tag breaks in two. The **Now** list is 30% taller than today. A changed card has
  six controls, on two or three lines.
- **C is tidy, but hides both.** Each takes one more press every time, and nothing on the page
  says an item has a link or a history. It still takes a quarter of a small phone's title.
- **D has room, but splits the pair.** Wider rows keep about as much as in C, though on a phone the
  icon can push a title onto another line. The link is one press everywhere. **History** needs the
  row opened even on a desktop, and isn't where saved versions have it. The link also sits inside
  the area that opens the row, so a near miss opens it.
- **A leaves an editor's phone rows exactly as they are**, which no other does. The cost is a tap to
  open the row first.
- **A costs a Viewer's phone rows some room.** With no other buttons there, both show at every width.
  At 320 px they take 31% of the title, and the **Now** list is 36% taller than today (B 45%, C 18%,
  D 9%). The title still has slightly more room than an editor's.
- **A cuts a few titles short on a tablet.** Below a list width of 56rem, its rows show **History**
  as an icon without its word, which is enough in English. In Welsh a moved and changed item shows
  111 of its title's 195 px, where today it shows 183, C 143 and D 147. Opening the row shows it
  whole.

## Recommendation

**A, corner and row's end.** **History** stays where people already find it on a saved version,
the two lighter buttons sit apart from those that change something, and someone editing on a phone
loses nothing. A Viewer's phone rows and Welsh tablet rows pay for that. If one press for the link
on a phone matters more, D is the next best.

## What the system supports

| Need                                   | Today                                                                                                                                                                                                            |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **History**, items and product details | Supported: both reads are open to every member, and the panel exists. No new read.                                                                                                                               |
| An item's address                      | `STY-315`, which comes first.                                                                                                                                                                                    |
| Saying the link is copied              | Supported: the announcement and its Welsh exist.                                                                                                                                                                 |
| A copy that failed                     | Supported: "Couldn't copy the link. Copy this address instead:" exists in both languages. **The dialog is new**: today those words sit at the top of the page, and a card or row has no room for a long address. |
| An unplaced item                       | **Can't happen in API mode**: the editor accepts only the six placements the API has. The mock-up shows one because the story asked; the build needn't handle it.                                                |
| Private edits in the panel             | **Gap.** The panel lists saves only. Someone looking at an item marked "Changed" won't find that change there, and nothing says why.                                                                             |

## Not tested

- Nobody but the designer has used these, and no screen reader was used.
- Automated checks (axe, and a scripted run of both controls) passed for each arrangement in six
  combinations of size, view, language, theme and person. The rule that all content sits in a
  landmark was off, since it reported the shell around the page rather than the items.
- **Today** matched the running editor pixel for pixel, bar the footer's version line and the
  moved mark, which the mock-up shows from the start. That was four views, on the same data.
- The new Welsh wording is a draft, for judging length only.

## Decisions needed

| #   | Question                                                             | Options                                                                                                                                     | Recommended |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 1   | Which arrangement?                                                   | **a** Corner and row's end (A) · **b** With Move, Edit and Remove (B) · **c** One menu (C), which reverses D1 · **d** Link by the title (D) | **a**       |
| 2   | Should the history panel say that private edits aren't listed in it? | **a** Yes, one line, only where the reader has private edits to that item or the product details · **b** No, leave the panel as it is       | **a**       |
