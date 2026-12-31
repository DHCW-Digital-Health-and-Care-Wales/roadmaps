# History and a link on every item — UX analysis

**31 December 2026 · Pass 2 · Design settled · Base `57b15a37c`**

[Open the design options](item-history-and-link-ux-analysis/item-history-and-link-ux-prototypes.html):
the **Selected** design, the four arrangements it came from, and the page as it is today. They work
at desktop, small desktop (1024 px), tablet and phone sizes, in **Cards** and **Compact**, in
English and Welsh, light and dark, as someone who can edit and as a Viewer.

**Where do an item's History and its link go on a roadmap's own page?** `STY-316` adds both, in
API mode. Before the mock-ups, the owner had decided that the link is an icon without words, that
Viewers have **History** too, and that so do the product details (`STY-316` D1, D5, D6).

## Settled design

The owner chose **C, one menu**, on 31 December 2026 and took it further (`STY-316` D8 to D10). The
page calls it **Selected**.

- **One … menu on every item**, in a card's corner and at a row's end, at every width: **Edit**,
  **Move**, **Undo changes** where there are some, **History**, **Copy link**, **Remove**. A removed item
  has **Undo removal** after **Move**, and no **Remove**. A new item has no **History** or link. A Viewer's menu
  has those two alone.
- **Move and Edit are also buttons** at a card's foot, and on a compact row from a desktop's width
  (64rem). On a tablet or phone a row has the menu alone.
- **Remove is only in the menu.** **Undo changes** and **Undo removal** stay buttons too, on a
  card and in an opened row.
- **Move** opens its choices in the same menu, under **Back**.
- **Copy link** has words and no icon of its own on the page. The **…** shows the tick.
- **The product details' History** is beside their **Edit**.
- **On a phone, the roadmap's History is in Manage.** A reader without **Manage** keeps the button.
- **The history panel says in one line that private edits aren't listed**, only where the reader has
  some to that item or the product details.

## Who uses them

| Who                                                 | What they want                                        | What matters                                           |
| --------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------ |
| [Product Lead](../backlog/personas/product-lead.md) | "Who changed this, and why?" "Here's the one I mean." | Moving and editing stay as easy as now, phone included |
| [Viewer](../backlog/personas/viewer.md)             | "When did this move?" "I'll send this to the team."   | Seeing both on a page that has no other item controls  |

Neither control changes anything, and neither is used as often as **Move** or **Edit**. So they
should be easy to find without crowding the title.

## The arrangements compared

| Design                        | On a card                                      | On a row                                                                                   |
| ----------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **A** Corner and row's end    | Both in the top corner                         | Both at the end, before **Move** and **Edit**; on an editor's phone, inside the opened row |
| **B** With Move, Edit, Remove | All five at the foot, looking alike            | All four at the end, at every width                                                        |
| **C** One menu                | A **…** button in the corner, with both inside | The same button at the end                                                                 |
| **D** Link by the title       | Link after the title, **History** at the foot  | Link after the title, **History** inside the opened row                                    |

The story first offered A, B and C; the mock-ups add D. **C reverses D1**: the link becomes a menu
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

## What the Selected design costs

The same measure as above, for an unchanged row in English.

| Who and where     | Today  | Selected | Change  |
| ----------------- | ------ | -------- | ------- |
| Can edit, 320 px  | 154 px | 194 px   | +40 px  |
| Can edit, 375 px  | 209 px | 249 px   | +40 px  |
| Can edit, 768 px  | 458 px | 578 px   | +120 px |
| Can edit, 1024 px | 458 px | 418 px   | −40 px  |
| Can edit, 1280 px | 714 px | 674 px   | −40 px  |
| Viewer, 320 px    | 234 px | 194 px   | −40 px  |
| Viewer, 375 px    | 289 px | 249 px   | −40 px  |
| Viewer, 1280 px   | 878 px | 834 px   | −44 px  |

- **Someone editing on a phone or tablet gains room**, and pays in presses: **Edit** takes two in a
  row, and **Move** three, each one more than today.
- **The narrowest desktop is the tightest.** At 1024 px the side menu is beside the page and the
  buttons are back, so a row has less room there than on a tablet. In English only the sample's one
  very long title is cut short, as it is today. In Welsh a moved and changed item shows 143 of its
  title's 195 px, where today it shows 183.
- **Nothing on the page says an item has a link or a history**, as in C.

## What was first recommended

**A, corner and row's end.** **History** stays where people already find it on a saved version,
the two lighter buttons sit apart from those that change something, and someone editing on a phone
loses nothing. A Viewer's phone rows and Welsh tablet rows pay for that. If one press for the link
on a phone matters more, D is the next best. The owner chose C instead (_Outcome_).

## What the system supports

| Need                                   | Today                                                                                                                                                                                                            |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **History**, items and product details | Supported: both reads are open to every member, and the panel exists. No new read.                                                                                                                               |
| An item's address                      | `STY-315`, which comes first.                                                                                                                                                                                    |
| Saying the link is copied              | Supported: the announcement and its Welsh exist.                                                                                                                                                                 |
| A copy that failed                     | Supported: "Couldn't copy the link. Copy this address instead:" exists in both languages. **The dialog is new**: today those words sit at the top of the page, and a card or row has no room for a long address. |
| An unplaced item                       | **Can't happen in API mode**: the editor accepts only the six placements the API has. The mock-up shows one because the story asked; the build needn't handle it.                                                |
| Private edits in the panel             | **Gap, now settled.** The panel lists saves only, so a change marked "Changed" isn't there and nothing says why. One new line will say so (`STY-316` S14).                                                       |

## Not tested

- Nobody but the designer has used these, and no screen reader was used.
- Automated checks (axe, and a scripted run of both controls) passed for each arrangement in six
  combinations of size, view, language, theme and person, **Selected** included. A second script
  tried each of the owner's choices on a phone, tablet and desktop. The rule that all content sits in a
  landmark was off, since it reported the shell around the page rather than the items.
- **Today** matched the running editor pixel for pixel, bar the footer's version line and the
  moved mark, which the mock-up shows from the start. That was four views, on the same data.
- The new Welsh wording is a draft, for judging length only.

## Decisions needed

| #   | Question                                                             | Options                                                                                                                                     | Recommended |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 1   | Which arrangement?                                                   | **a** Corner and row's end (A) · **b** With Move, Edit and Remove (B) · **c** One menu (C), which reverses D1 · **d** Link by the title (D) | **a**       |
| 2   | Should the history panel say that private edits aren't listed in it? | **a** Yes, one line, only where the reader has private edits to that item or the product details · **b** No, leave the panel as it is       | **a**       |

## Outcome

Decided by the owner on 31 December 2026, and recorded in `STY-316`, which can be built once `STY-315` is in.

| #   | Question                                               | Answer                                                                                             | Recorded                    |
| --- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | --------------------------- |
| 1   | Which arrangement?                                     | C, one menu, holding every action. Reverses D1, the wordless link icon                             | `STY-316` D8, S10, S11, S13 |
| 2   | What does a compact row show beside the menu?          | **Move** and **Edit** on a desktop, nothing on a tablet or phone. **Edit** comes first in the menu | `STY-316` D9, S10, S11      |
| 3   | Should the panel say that private edits aren't listed? | Yes, in one line, only where the reader has some                                                   | `STY-316` D10, S14          |
