# Example roadmap spreadsheet

Use these five CSV files to test the [editor](../../apps/editor/README.md) and
[public site](../../apps/public-site/README.md) without changing live roadmaps.
Each file represents one tab. All the data is fictional.

## Create a test spreadsheet

1. In a new Google spreadsheet, choose **File → Import → Upload**. Import
   [Roadmaps.csv](Roadmaps.csv) with **Replace current sheet**. Name the tab
   `Roadmaps` and keep it first.
2. Import [ProductA.csv](ProductA.csv), [ProductB.csv](ProductB.csv) and
   [ProductC.csv](ProductC.csv) with **Insert new sheet(s)**. Name each tab
   exactly as it appears in the `Sheet` column: `ProductA`, `ProductB`, `ProductC`.
3. Import [Template.csv](Template.csv) as `Template`. The editor copies this tab
   to create a roadmap, keeping the header but not the example items.

Copy the ID between `/d/` and `/edit` in the spreadsheet’s URL.

- **Editor:** set `VITE_GOOGLE_SPREADSHEET_ID` in `apps/editor/.env.local`
  [before connecting Google](../../apps/editor/README.md#connect-google-sheets).
  You should see all three roadmaps.
- **Public site:** share the test spreadsheet as **Anyone with the link → Viewer**.
  This exposes every tab, including unpublished content. Run
  `SHEET_ID=your-spreadsheet-id pnpm site:sync && pnpm site:dev` from the repository
  root. Only Product A and Product B should appear. Product C has `Enabled` set to `No`.

To try the [API import](../../apps/api/README.md#import-a-spreadsheet), use the CSVs
directly. You don’t need a Google account.

## Change the examples

Keep these files importable. Use fictional data only and put malformed examples
in individual tests. The editor’s [Sheets tests](../../apps/editor/tests/e2e/fixtures/fake-sheets.ts)
read the CSVs directly. If published content changes, update the public site’s
[example snapshot](../../apps/public-site/e2e/fixtures/roadmaps.json) by hand.
Its [parser test](../../apps/public-site/scripts/parse-roadmap.test.ts) checks they agree.

For a [format change](../../README.md#spreadsheet-format), update both apps’ parsers
and tests, the examples, the format reference and the relevant
[index](../../docs/analysis/roadmaps-tab-format.md) or
[roadmap tab](../../docs/analysis/roadmap-tab-format.md) analysis and decision together.
