# Comparing two versions of a roadmap — UX analysis

**25–28 December 2026 · Pass 2 · Design settled · Base `c2a79a0d9`**

[Open the chosen design](compare-versions-ux-analysis/compare-versions-chosen-design.html),
or [the 30 designs it came from](compare-versions-ux-analysis/compare-versions-ux-prototypes.html).
Both work at 1280 and 375 px, in light and dark, on any two of the eight sample versions.

**What changed between any two saved versions of a roadmap?** This covers showing the
differences and choosing the two versions, with one item's history beside them. EPC-032
holds the stories, and STY-192 the owner's decisions on the design (D6–D18). Their answers on
the stories changed a few details that the mock-up still shows the old way
([what changed](#what-the-stories-changed)).

## Settled design

The owner chose **30**, **27** and **24** on 27 December 2026, then changed 30
(STY-192 D6–D17).

- **Compare with…** joins **History** on every saved version's page. Its menu offers the
  version before, what the public sees now and the latest draft; **Another version…** opens
  **Version history**. [Publication review](review-before-publishing-ux-analysis.md#settled-design) governs draft comparisons.
- It uses the saved version's framed paper, with both dates, who saved each and why.
- It says only what differs, never why, or whether it is early, late or good. Moves read
  "moved from Next to Now".
- The briefing is a cover note clipped across the page. Its first line, in ordinary weight,
  counts the changes. It opens to **Moved**, **Added or removed** and
  **Edited**, a bullet for each change, whose name jumps to it.
- **Marked up** marks the words in place, in one column with each field's name beside its
  words, no line over 80 characters. **Before and after** puts both versions side by
  side or, where two cards don't fit, on cards that turn over. Switching keeps the change
  in view.
- In both views, what is the same sits in quiet grey panels that say only how much:
  "2 items the same". The whole row opens one; its items sit inside, flat and grey.
- **Previous change** and **Next change** go to the start of a change, outline it and say
  "Change 3 of 9", in page order. The product details count as one change, as does each
  horizon's or section's order, at its heading.
- Those buttons and the view switch pin under the briefing. The dates scroll away
  ([layout](review-changes-header-ux-analysis.md#settled-design), STY-303).
- Each change has one row and one number in both views. Where a moved item landed, the
  older side shows its older wording, marked "Was in Next".
- A card, here or in a saved version, starts with its title, any labels below, and
  **History** top right, opening the item's story (24) in a side panel: each save that
  changed it, newest first, by whom and why.
- Tags and organisations show today's names, unsaid.

## Readers and what they ask

- **Carys**, a [Product Lead](../backlog/personas/product-lead.md), is about to publish:
  "What will the public see that they don't see now?" She needs the exact words.
- **Huw**, a [Viewer](../backlog/personas/viewer.md), is on his phone before a meeting:
  "What has moved since the last one?" He needs the gist in under a minute.
- **Gareth**, a [Tenant Admin](../backlog/personas/tenant-admin.md), is checking a
  colleague's work: "Did anything get dropped, and is it all accounted for?"

## What was tried

The history is adapted from the
[shared example](roadmap-drafting-and-publishing-ux-sample-world.md), with fewer items at the
start and four later saves, up to 18 March 2027. The chosen design's page adds a Welsh-only
edit to the small tidy-up. Every design was opened, and every control
pressed, on four comparisons at both sizes:

| Comparison                | What it tests                                                 |
| ------------------------- | ------------------------------------------------------------- |
| Published to latest draft | The usual case: 8 of 12 items changed, and one product detail |
| A small tidy-up           | Two reworded items among nine: is the change easy to find?    |
| Typos and a new order     | Changes that are hard to see: an apostrophe and a reordering  |
| Since the beginning       | Five months of work, where most of the roadmap is different   |

## What every design shares

- It opens in the framed paper of a saved version
  ([settled design](snapshots-and-publication-ux-analysis.md#settled-design)), headed
  **Compare versions**, with both dates, who saved each and why.
- The older version is always **From** and the newer **To**, whichever was chosen first.
- An item is matched by its ID, so a renamed item is one change, not a removal and an
  addition.
- There are five kinds of change: added, removed, moved, edited and reordered. A move says
  what it means: delivered, brought forward, pushed back, stopped or restarted.
- Colour is never the only sign. Removed words are struck through and added words
  underlined, and each kind of change has a word and an icon.
- An edit to three words or fewer of a description is called a small wording change.

## How they compare

"Screens" is how far the comparison runs below its heading, in screenfuls, for the small
tidy-up and then the usual case. Lower means less scrolling to be sure nothing was missed.

| Design                   | Phone     | Desktop   | Best at                                  | Falls short                                              |
| ------------------------ | --------- | --------- | ---------------------------------------- | -------------------------------------------------------- |
| 1 Side by side           | 4.5 → 7.2 | 4.1 → 8.3 | Reading old and new wording whole        | The longest; a phone shows one version at a time         |
| 2 Marked-up page         | 4.5 → 6.6 | 2.9 → 3.7 | Seeing words change where they sit       | A small edit hides among unchanged items                 |
| 3 Notes in the margin    | 2.6 → 3.4 | 2.7 → 5.0 | A clean read of the newer version        | Notes grow longer than the items they describe           |
| 4 List of changes        | 1.1 → 3.5 | 0.7 → 2.4 | Working through changes by kind          | Loses where each item sits on the roadmap                |
| 5 Before and after table | 2.4 → 4.2 | 0.9 → 1.5 | Checking every item in order             | Cramped wording                                          |
| 6 Ghosts and trails      | 1.8 → 3.4 | 0.8 → 1.5 | Where one item came from                 | Trails tangle when many items move; none on a phone      |
| 7 Where items went       | 1.7 → 2.5 | 1.2 → 1.8 | The overall flow between placements      | Says little about wording                                |
| 8 Progress tracks        | 1.8 → 3.1 | 1.1 → 1.9 | Momentum: what moved closer or further   | Wording is a step away                                   |
| 9 Spot the difference    | 2.8 → 4.4 | 1.0 → 1.6 | Seeing both whole roadmaps at once       | Stacks on a phone, which loses the point                 |
| 10 How much changed      | 1.3 → 1.7 | 0.6 → 0.7 | The busiest spots at a glance            | "Large" and "small" are our judgement, not the reader's  |
| 11 Folded page           | 1.7 → 4.5 | 1.2 → 3.5 | Skipping what is the same, in real order | Long when most items changed                             |
| 12 Tracing paper         | 4.7 → 9.7 | 4.0 → 8.1 | Tiny edits to one card                   | Half-lines stop matching once wording wraps differently  |
| 13 Hold to peek          | 4.7 → 6.4 | 3.0 → 4.0 | Noticing movement, as the eye does       | Relies on memory, and on holding a key                   |
| 14 Flip a card           | 4.7 → 7.4 | 3.1 → 4.2 | One item at a time, playfully            | Never shows both sides together                          |
| 15 One change at a time  | 1.8 → 1.7 | 0.9 → 0.9 | Presenting to a group; missing nothing   | Slow for a quick look                                    |
| 16 Briefing note         | 0.5 → 1.0 | 0.4 → 0.5 | The gist, fastest of all; easy to share  | Exact words are a step away                              |
| 17 Ask a question        | 1.7 → 1.2 | 0.9 → 0.9 | Answering one question                   | You must know what to ask                                |
| 18 Who it affects        | 1.5 → 4.8 | 0.8 → 3.6 | Updating one health board                | Most items are for All Wales, so the lists repeat        |
| 19 Then and now          | 1.7 → 6.6 | 1.2 → 4.7 | Plain statements, no layout to decode    | Long                                                     |
| 20 Front page            | 1.0 → 3.0 | 0.5 → 1.2 | What matters most, by size               | We choose the headline; that can feel like spin          |
| 21 Departures board      | 1.4 → 2.2 | 0.9 → 1.3 | Scanning timing                          | "Delayed" and "Cancelled" are strong words for a roadmap |
| 22 Balance sheet         | 2.0 → 3.7 | 1.5 → 2.6 | Proving nothing was lost                 | Dry, and little use for wording                          |
| 23 Lifelines             | 2.1 → 2.5 | 1.5 → 1.8 | An item's whole life, stops and restarts | Needs every version in between                           |
| 24 One item's story      | 2.8 → 2.7 | 1.9 → 1.9 | Who changed this item, when and why      | One item only; needs every version in between            |
| 25 Play it back          | 1.8 → 1.9 | 0.8 → 0.9 | Telling the story in a meeting           | Slow, and easy to look away from                         |
| 30 The three together    | 2.1 → 5.3 | 1.5 → 3.9 | The gist, then the place, then the words | More on the page than any one idea                       |

Designs 26–29 choose the two versions, and each shows a simple result:

| Design                   | Best at                                             | Falls short                                                   |
| ------------------------ | --------------------------------------------------- | ------------------------------------------------------------- |
| 26 Two pins              | Any two versions, seen in the list they come from   | Two columns of buttons to learn                               |
| 27 Compare with…         | The common cases in one press, from the page itself | You open one of the two versions first                        |
| 28 Drag along a timeline | Seeing how long a version was public                | Fiddly when saves are close together; needs publication dates |
| 29 Say it in words       | Asking without knowing any dates                    | Always counts back from the newer version                     |

**What the comparison shows.** People ask three things, in this order: what happened, where,
and in which words. Each familiar design answers the last question well and the first
badly. The shortest designs do the reverse. No single idea answers all three.

## Recommendation

Build **30 · The three together**, reached from **27 · Compare with…**.

1. The briefing note (16) opens the page, so Huw can stop reading there.
2. The folded roadmap (11) follows, with changed words marked in place, for Carys. Item
   names in the note jump to it.
3. **Before and after** (1) is one switch away, for anyone who finds marked-up text hard
   to read. On a phone it flips between the two dates and keeps your place.

**Compare with…** goes on every saved version's page. It offers the version before, what
the public sees now and the latest draft, then every other version. That reaches any two
versions without a new screen to learn.

Keep **24 · One item's story** for the history of one item. It answers "who changed
this, and why?", which no comparison of two versions can.

## What the system supports

| Need                                         | Today                                                                                                                                                                                                                                              |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Any two versions, compared                   | Supported. `GET …/snapshots` lists them and `GET …/snapshots/{snapshotId}` reads each, for every member of the organisation. The editor can compare the two itself, so the recommended design needs **no API change**.                             |
| Names of tags, organisations and lists       | **Gap.** A saved version is returned with today's names (ADR-015 _Publication_, Option 2). Renaming a tag therefore never shows as a change, and an old version shows the new name. Historical names need the `lists_revision` reading in STY-283. |
| Every save in between (23–25)                | One item's (24) and the product details' are supported: STY-281 and STY-288 added history reads over `change_summaries`. **Gap** for a whole roadmap's (23, 25), which would mean reading each version one by one, slow for a long history.        |
| When each version was public (28)            | **Gap.** The API returns only the last publication time. Publication periods are STY-284.                                                                                                                                                          |
| An item removed, then added back with its ID | Reads as one item (ADR-015's accepted residual). Rare.                                                                                                                                                                                             |
| Edits you have not saved to the shared draft | Not covered: only saved versions are compared.                                                                                                                                                                                                     |

Welsh wording is not written. The note's sentences (16) need care there, because they are
assembled from parts and Welsh mutates words after some of them.

## Not tested

- Nobody but the designer has used these. Watching two or three Product Leads and a Viewer
  try **30** on their own roadmap would test the order of the three questions.
- **Listen** in 16, swiping in 15 and dragging in 12 and 28 were not tried on a real phone.
- No screen reader or high-contrast mode was used.

## Decisions needed

None are open. The owner answered all four on 27 December 2026:

| #   | Question                                           | Options                                                                                                                   | Chosen              |
| --- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 1   | How should a comparison look?                      | **a** The three together (30) · **b** Folded page alone (11) · **c** Side by side (1) · **d** another, or a different mix | **a**, with changes |
| 2   | How do you choose the two versions?                | **a** Compare with… (27) · **b** Two pins in Version history (26) · **c** Both                                            | **a**               |
| 3   | Can it ship before old tag and organisation names? | **a** Yes, using today's names, and say so on the page · **b** No, build the historical names first                       | **a**               |
| 4   | Which idea do we keep for the history half?        | **a** One item's story (24) · **b** Lifelines (23) · **c** Play it back (25) · **d** None yet                             | **a**               |

## Outcome

STY-192 D6–D9 record the answers and the owner's changes to 30: the count of changes in
ordinary weight, the briefing folded to its first line, and buttons to the previous and
next change that stay in the pinned header.

Pass 2 put them together in one design and tried it on seven comparisons at 1280, 1024,
375 and 320 px, stepping through every change in both views and both directions. That
trial led to two details the owner has since agreed (D14): the header pins sooner than the
saved version's, and a moved item's older wording shows where it landed. _Not tested_ above
still applies.

On 28 December the owner dropped the line about today's names and found the full briefing
too much a part of the page to hold attention. Of five containers (a cover note, a titled
box, a tinted band, the app's notice and a side panel), they chose the cover note with
three headed groups, and brought item history into the design (D9, D10).

The owner then asked for every text to be reviewed: "brought forward from Next to Now" says
work started sooner, when its time may simply have come. A saved version holds no reasons,
so the words now give none (D11–D13). The review also found that the briefing hid
the edits to items that had moved, and that it called an item "stopped" whose own text said
"paused". DEF-082 corrects the same slip in the editor's Remove dialog.

Inside the briefing, the owner chose bullets over plain lines and sentences (D14).

### Before and after on a phone

A phone showed one date at a time, with a switch in the header. The owner found that hard
to follow, and asked whether turning over one card (14) would work better there, keeping
side by side wherever two cards fit. The switch redraws the whole page: in the usual case
its length jumps between 4,900 and 6,000 px, and each moved item sits in two places.

The owner agreed to cards that turn over, by a tap anywhere on them (D15), with four
changes to 14:

- Each item appears once, where it is now, in the same order as **Marked up**.
- Both sides share their rows, so the tags, title and each field keep their height and only
  the words change. A field one version lacks says "Not filled in" there.
- An item only one version has doesn't turn over. Its card says "Only in this version".
- There is no **Turn all over**, which would bring the first problem back. A changed order
  lists both orders at once, as **Marked up** does.

It still never shows both sides of a card together; **Marked up** does that. It also doesn't
show the older roadmap as a whole, which means opening that saved version. Two versions
saved on the same day need their times on the card and in the pinned header, which the
sample history doesn't show.

### What is the same

**Before and after** had a switch between **Only changes** and **Everything**, and **Marked
up** had strips that listed names. The owner asked for the strips in both views, saying
only how much is the same. They also found the strips' dark lines harsh, the side edges
lost on hover, and an opened strip's items cut off from it and as bright as changed ones.

The strips became panels with one soft edge all round, which hovering leaves alone. Opened
items sit inside, one to a row: in **Before and after** a panel lies across both versions,
and half a row would look like one side. Every horizon keeps its heading, so no panel has
to name it. **Show what's the same** opens or closes them all in either view.

The owner then suggested dropping the panels' **Show** and **Hide** links, as too prominent
for something quiet and rarely used (D17). Nothing is lost: the whole row was already the
button, and the app's compact item rows open the same way, by the whole line, with a chevron
that turns. The toolbar's button still says it in words. A "The same" label on each opened
item went too, at the owner's request: its panel already says so.

A panel of whole items has the bar that sits under every card (D17). Without it, one directly
below a changed card looked less significant than the panel at that card's foot. The cards
inside it have none.

### How wide Marked up should be

The owner found its cards too wide to read on a full desktop, the more so with old and new
words run together. At 14 px a line had room for 143 characters in a 1280 px window and 170
in a 1600 px one. The [NHS service manual](https://service-manual.nhs.uk/design-system/styles/layout)
asks for 70 to 80, and [WCAG 1.4.8](https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation)
for no more than 80. **Before and after** already stays within 80.

Two layouts did too, at 1024, 1280, 1440 and 1920 px. The owner chose one column (D16):

| Layout                                                            | Best at                                                                                               | Falls short                                                                                                                                                              |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **One column**: 46rem wide, each field's name beside its words    | One path straight down, in the roadmap's own order; 12% shorter than the full width in the usual case | Leaves about a third of a wide page empty                                                                                                                                |
| **Two columns**: cards two to a row, as on a saved version's page | Fills the page; 17% shorter than the full width in the usual case                                     | Looks like **Before and after**, where left means older; a short card beside a long one leaves a gap; what is the same must move to one panel at the end of each horizon |

### How a card starts

The owner asked for **History** in the top-right corner of every card (D16), and whether the
title should come before the labels, such as **Edited**, with those beside or below it.

The title comes first (D17): it says which item this is before what happened to it, and the
app's own item and roadmap cards do the same, with any label directly below. The owner
compared two places for the labels, and chose below:

- **Below the title**. Labels start in the same place on every card, and the
  two sides of **Before and after** stay level.
- **Beside the title**. It saves a row in **Marked up** on a desktop. In **Before and after**
  the labels often fit beside the title on one side but not the other, so the sides stop
  lining up, and on a phone they mostly drop below anyway.

Both sides of **Before and after** now carry the labels, so that their fields start level.

### What the stories changed

On 28 December the owner answered eleven questions about the stories. The mock-up was not
redrawn, so it differs from the stories in these places:

| In the mock-up                                                        | In the stories                                                                                                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Another version…** lists the rest in the menu, by date and author   | It opens the **Version history** panel, which shows each save's note, since a roadmap saved weekly has 52 in a year (STY-286)  |
| The menu of versions doesn't say which one stays                      | It is headed by the version kept, which was the agent's choice (STY-286)                                                       |
| A comparison starts from a saved version only                         | **See what's changed**, on the shared draft's page, compares what the public sees with the latest draft (STY-278)              |
| An item's history starts with the oldest save, and its dates are text | The newest comes first, and a date opens that version (STY-281, STY-282)                                                       |
| "4 saves without a change" opens to their dates and authors           | Those saves aren't mentioned, since the dates already show the gaps (STY-281)                                                  |
| The version open behind an item's history is marked "This version"    | It is marked **Viewing**, as in **Version history**, which was the agent's choice (STY-282)                                    |
| Cards only                                                            | **Compact** has **History** at the end of each row of a saved version (STY-282)                                                |
| English only                                                          | In Welsh, an edit to an English text is marked "(Saesneg)" only where that text has Welsh too (EPC-032, _Words_)               |
| A short word between two changed ones is marked as removed and added  | A word that stays the same is never marked, which was the agent's choice (STY-285)                                             |
| What is the same in the product details is counted in "details"       | It is counted in "fields", as in an item (STY-278)                                                                             |
| A removed item is at the foot of its horizon or section               | It sits where it was (STY-278), after the item it followed, which was the agent's choice (STY-285)                             |
| The briefing is inside the pinned header, on a plum tint              | It is under the header's dotted line, so it scrolls away, on the theme's muted surface, which was the agent's choice (STY-279) |
| A change gone to has one outline however it was reached               | By keyboard it has the yellow focus ring, and by pointer a blue outline, which was the agent's choice (STY-279)                |
| A step's outline goes at the first scroll                             | It stays until the reader comes to another change or moves focus on, which was the agent's choice (STY-287)                    |
| On a phone the count is short, "4 of 9"                               | It reads "Change 4 of 9" at every width (STY-287)                                                                              |
| Side by side, a change gone to has its newer card outlined            | The outline is round both its cards, which was the agent's choice (STY-280)                                                    |
| An item is "Not on the roadmap yet" in one version, or "Removed"      | That side says "Not in this version", which was the agent's choice (STY-280)                                                   |
| The older side of a card that turns has a plum tint                   | It has a plum edge all round, which was the agent's choice (STY-290)                                                           |
| Changing the view turns every card back to its newer side             | A turned card stays turned, as a panel stays open, which was the agent's choice (STY-290)                                      |

They also chose to build item history before **Before and after**, and to remember which of
the two views a reader last chose on their device (STY-280 and STY-290).
