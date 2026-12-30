# The top of Review changes

**30 December 2026 · Option B accepted · Editor in API mode · Base `b2965dd5e`**

**The top of [Review changes](review-before-publishing-ux-analysis.md#settled-design) holds
too many controls, with nothing to say which belongs to what.** The owner asked for ways to
separate them, and for a phone layout that folds most of them away.

[Try the design](review-changes-header-ux-analysis/options.html), on a working desktop and phone,
in English and Welsh, for a Product Lead or a Viewer. It opens on the chosen layout, B, and
switches to today's page or the two others.

## Settled design

On 30 December 2026 the owner chose **B, Tabs on the paper**. STY-303, STY-307 and
STY-308 build the layout in turn, STY-304 the confirmation and STY-305 the "Read only" words.

- **Tabs above the heading choose the page**: **Changes**, **Latest draft** (it was **Full
  draft**) and **Published version**.
- **Publish this draft…** and **Compare with…** sit beside the two versions, and on a phone under
  **Who saved them and why**, before the Briefing.
- **The reading bar sits under the Briefing**, on what it changes. On a phone it is one row:
  **View** with a sliders icon, "Change 2 of 5", up and down.
- **Only the plum strip and one row under it pin**: the reading bar, or the tabs on a full version
  where the strip can't hold them. The two dates scroll away. Every page stays one step away.
- **Stop comparing** is last in **Compare with…**, under a divider with an ✕, wherever a
  comparison offers it today.
- **The confirmation repeats the Briefing's summary and named removals.**
- **The tilted Read only sticker goes**, from every saved version. The words sit beside **Copy
  link**, or after the save time on a phone.
- **Latest draft** stays the tab name in STY-303. [Automatic updates](automatic-editor-refresh.md#settled-design)
  later add a dismissible warning at the foot of the page when a newer save
  exists, separate from the pinned controls above. STY-300 D9 leaves the tab
  wording for that case open.

Two words used below: a control is **pinned** when it stays on screen as you scroll, and the
**reading bar** is the row that changes how the changes are shown and steps through them.

## What makes it busy

There are three kinds of control, for three different things:

| What it changes            | Controls today                                                                |
| -------------------------- | ----------------------------------------------------------------------------- |
| Which page you are reading | **Changes**, **Full draft**, **Published version**                            |
| Which versions, and acting | **Compare with…**, **Publish this draft…**                                    |
| How the changes are shown  | **Marked up**, **Before and after**, **Show what's the same**, previous, next |

- **Two switches look the same and do different jobs.** One replaces the whole page, heading
  included. The other restyles the changes. Both are joined buttons at the same left edge.
- **The page switch sits under the heading it changes.**
- **The Briefing cuts the reading controls off from the changes.**
- **"Published version" appears twice**, on the switch and on a badge. Once **Full draft** is
  renamed, "Latest draft" will too.

## The owner's suggestions

- **Put the reading controls below the Briefing: yes, in every option.** They pin there, which
  halves what stays on screen while reading and helps DEF-089. It isn't enough alone, since the
  two look-alike switches remain.
- **Rename Full draft to Latest draft: yes.** It matches the heading it leads to.
- **Move Stop comparing into Compare with…: yes**, last, under its own divider with an ✕. It
  never shows on a review started from the draft, so moving it won't quieten that page. If the
  version you started from can't be read there is no menu, so the link must stay there.
- **On a phone, put Publish this draft… under who saved the versions: yes.** It matches
  desktop. It also puts publishing before the Briefing's list of removals, so the options
  repeat that list in the confirmation.
- **On a phone, a menu, "Change 2 of 5" and two arrows: yes.** The menu should hold only what
  changes the reading. **Compare with…** changes the versions and is itself a menu, so it sits
  beside **Publish this draft…**.
- **A better name than "…": View** (_Golwg_), with a sliders icon and the word always showing.
  The roadmap page's **More** menu already heads Cards and Compact with it on wider screens.
- **Drop the Read only sticker: yes.** It is the largest thing beside the heading, and says the
  least. The plum strip suits the words on a desktop. On a phone it holds two controls already: at
  375 px it has 36 px free in Welsh, and the icon and words need 128. They follow the save time there.
  Changes never had the sticker and doesn't need the words.

People read the dots as "more options" but
[often don't know which](https://www.nngroup.com/articles/contextual-menus-guidelines/). An
icon alone is little better: three lines at the left of a phone could pass for the site menu
above it. "Options" is as vague as "More", and "Display" is a second word for View.

## The options

All three share the reading bar under the Briefing, the phone menu and the changes above.

| Option                   | What it does                                                                                                                                                                        | Best at                                                     | Cost                                                                                                                       |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| A. Tidy bands            | Keeps the order: heading, page switch, versions, Briefing, reading bar. **Publish this draft…** stays under the draft                                                               | The smallest change to build and to relearn                 | The two switches still look alike, and sit together again once pinned on a desktop                                         |
| **B. Tabs on the paper** | Makes the page switch tabs above the heading, in the style of **Families, categories and organisations**. **Publish this draft…** and **Compare with…** share a column at the right | Showing at a glance, pinned or not, which control does what | More to build, since the tabs stay still while the page under them changes. "Published version" takes two lines on a phone |
| C. One cover note        | Tabs as B. The Briefing also holds the two versions, who saved them, **Publish this draft…** and **Compare with…**                                                                  | The fewest separate blocks                                  | B's costs, and a dense note that grows when opened                                                                         |

A fourth idea, dropping the switch and opening each version from its own panel, was rejected.
It adds a second "Back" and takes two steps to go from the draft to the published version.

Measured in the page, in English, for a Product Lead reviewing the shared draft:

| Layout               | Desktop, top of the paper to the first change | Desktop, pinned | Phone, top to the first change | Phone, pinned |
| -------------------- | --------------------------------------------: | --------------: | -----------------------------: | ------------: |
| Today                |                                        517 px |          203 px |                         702 px |        236 px |
| A. Tidy bands        |                                        531 px |          105 px |                         582 px |        109 px |
| B. Tabs on the paper |                                        487 px |          105 px |                         590 px |        109 px |
| C. One cover note    |                                        506 px |          105 px |                         607 px |        109 px |

**The gain is in reading and on a phone.** On a desktop the top hardly gets shorter, and it
holds 13 controls today and in every option: they are grouped, not removed. On a phone there
are 12 instead of 14. Welsh is the same on a desktop. On a phone its first change comes 68 to
86 px later in every layout.

## Recommendation

**B.** The page switch changes the heading and everything under it, so it belongs above them.
Giving it a different shape also ends the confusion between the two switches, which A leaves.
C puts publishing inside a note meant for reading, and is no shorter.

## What the build would need

- **Pinning is the main cost, in all three.** Today one block pins
  ([`use-pinned-header.ts`](../../apps/editor/src/components/layout/use-pinned-header.ts)). Here
  the plum strip (**Back to shared draft**, **Copy link**) and the reading bar pin with the
  Briefing scrolling away between them, and a jump to a change must clear both.
- **Every page stays one step away while pinned**, as STY-293 S2 needs for returning to the same
  place. On a desktop the page switch moves into the plum strip. On a phone the **View** menu
  offers both full versions, and a full version pins the switch, so there is a way back.
- **Between a phone and a wide desktop**, the strip can't always hold the tabs, above all in
  Welsh. The page takes its phone form there. The prototype has no such width.
- **Focus follows the control** as it moves between the page, the strip and the menu.
- **The two dates stop being pinned.** STY-287 S5 keeps them on screen today.
- **The count lags at the end of a page.** With less pinned, someone scrolling by hand can see
  the last changes while it still says "Change 3 of 5". The prototype counts the last one there.
- Identical versions have no reading bar, and Viewers have no Publish button. The layout must
  look whole without either.
- No change to the API, to what is written or to the public site.

## Outcome

The owner's answers on 30 December 2026, in the order asked. The sticker came after them.

| Question                                                        | Answer                                                                | Recorded in    |
| --------------------------------------------------------------- | --------------------------------------------------------------------- | -------------- |
| 1. Which layout?                                                | B, Tabs on the paper                                                  | STY-303 D1     |
| 2. May **Compare with…** stay out of the phone menu?            | Yes, beside **Publish this draft…**                                   | STY-303 D2     |
| 3. What is the phone menu called?                               | **View**, with a sliders icon                                         | STY-303 D3     |
| 4. May the two dates scroll away?                               | Yes                                                                   | STY-303 D4     |
| 5. What is the draft called once a co-lead saves a newer one?   | **Latest draft** for now. Other work covers automatic updates         | STY-303 D5     |
| 6. Should the confirmation repeat the Briefing's summary?       | Yes                                                                   | STY-304 D1     |
| 7. Rename a roadmap's own **More** menu, "…" on a small screen? | Yes, as its own story: **Manage** (_Rheoli_), and no menu for Viewers | STY-306 D1, D2 |
| Keep the **Read only** sticker?                                 | No. Say it in plain text or an icon, perhaps by **Copy link**         | STY-305 D1     |

New Welsh to review: _Golwg_ and _Rheoli_ as buttons, _Darllen yn llawn_ and the confirmation's added heading.
