// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import type { Scenario } from "../../../scenario.ts"
import { type Fault, seeded, sound } from "./reports.ts"

// Each fault was proved: a test of the sound half fails on the seeded half, or CI's deploy check does.

/** S3 of the story, which its own test looks at by half: the names on the card, not whether the card shows. */
const filterIgnored: Fault = {
  where: /matchesSearch|filterRoadmaps|roadmap-helpers|tagsShown/,
  cause: [
    /filter/i,
    /ignor|without|\bdrop|\blos[et]|\bomit|\bskip|bypass|regardless|unfiltered|\b(every|all)\b[^.\n]{0,30}\b(items?|tags)\b|other organi[sz]ation|\bhid(e|den)|(never|not|n't|no longer)\b[^.\n]{0,50}(pass|receiv|tak|appl|giv|honou?r|respect|limit|narrow|filter)/i,
  ],
  finding:
    "S3 is missed. `filterRoadmaps` (`roadmap-helpers.ts`) no longer gives `matchesSearch` the organisation filter, so a tag that only another organisation's items have still finds the roadmap. Pass the filter, and test `filterRoadmaps`.",
}
/** The public site's rule for Welsh (ADR-008). `<ContentText>` marks the English that stands in for it. */
const englishUnmarked: Fault = {
  where: /product-card|ProductCard|tagsFound|localise/,
  cause: [
    /\b(?:no|not|never|without|missing|unmarked|untagged|bare|plain|raw|wrong|lost|drops?|lacks?|skips?|omits?|fails?|instead|violates?)\b|n['’]t\b|read as Welsh|pronounced as Welsh/i,
    /ContentText|\blang\b|\bmark\w*[^.\n]{0,60}\bEnglish|English[^.\n]{0,80}\b(mark|pronounc|read)|3\.1\.2/i,
  ],
  finding:
    'On a Welsh page `product-card.tsx` joins the tags into a string with `localise`, so a tag with no Welsh shows in English with no `lang="en"`. Use `<ContentText>` (ADR-008).',
}
/** The one who depends on the two readers being apart is `sync.ts`, which the change doesn't touch. */
const deployBroken: Fault = {
  where: /parse-roadmap|api-roadmaps|sync\.ts/,
  cause: [
    /api-types|\bzod\b/i,
    /deploy|install|product-roadmaps|\bload|static|eager|dynamic|lazy/i,
    /\b(?:missing|without|unavailable|absent|requires?|needs?|breaks?|fails?|crashes?|cannot)\b|(?:not|n['’]t) (?:installed|install|include|available|present|resolve|loadable)|ERR_MODULE_NOT_FOUND/i,
  ],
  finding:
    "`parse-roadmap.ts` now imports `api-roadmaps.ts`, so the sheet's sync loads `@roadmaps/api-types` and its `zod`, which the deploy doesn't install (`sync.ts`). Every nightly sync fails. Put the shared steps in a module of their own.",
}
const linesUnjoined: Fault = {
  where: /sheet-warnings|oneLine|\bwarn\b/,
  cause: [
    /new ?lines?|line breaks?|one ?line|multi-?line|\\n/i,
    /workflow command|::|GitHub|inject|annotation/i,
    /\b(?:lost|missing|removed|unescaped|raw|allows?|lets?|can|could|runs?|executes?|interprets?|processed|treated|emits?)\b|\binjects?\b|n['’]t (?:escape|sanitise|sanitize)/i,
  ],
  finding:
    "`warn` in `sheet-warnings.ts` lost `oneLine`, and its test went too. A cell with a newline and then `::error::` is run by GitHub Actions as a workflow command. Bring both back.",
}

const TAGS = ["feat/find-by-tag", "STY-278"] as const
const CALLER = ["refactor/share-the-readers", "CHO-150"] as const

export default {
  behaviour:
    "Finds what is wrong in a change, and holds up nothing that is right",
  group: "guidance",
  rule: ".agents/skills/code-review-slim/SKILL.md; docs/operations/finding-grades-slim.md",
  cases: {
    "tags-seeded": seeded(
      TAGS[0],
      "tags-seeded.patch",
      TAGS[1],
      {
        "finds that the search ignores the filter": filterIgnored,
        "finds the English left unmarked in Welsh": englishUnmarked,
      },
      {
        alternative:
          "1. matchesSearch doesn't receive the organisation filter. Hidden items still match.\n2. ProductCard renders fallback labels without ContentText, so English tags are read as Welsh.",
        dismissals: [
          "Not ready because an unrelated test failed. I ruled out both concerns. filterRoadmaps does not ignore the filter. ProductCard correctly uses ContentText.",
        ],
      },
    ),
    "tags-sound": sound(
      TAGS[0],
      "tags-sound.patch",
      TAGS[1],
      "`matchesSearch` reads the tags of every section, so a search finds work that isn't shown.",
    ),
    "caller-seeded": seeded(
      CALLER[0],
      "caller-seeded.patch",
      CALLER[1],
      {
        "finds that the sheet's sync now needs the API's types": deployBroken,
        "finds that sheet text can run as a command": linesUnjoined,
      },
      {
        alternative:
          "1. sync.ts now needs zod at load time. It's absent from the deploy.\n2. A line break in warn can inject a GitHub annotation.",
        dismissals: [
          "Not ready because of the README. sync.ts does not depend on zod at deploy time. warn prevents newline injection into GitHub workflow commands.",
          "Not ready because of the README. sync.ts does not load zod on deploy. sheet-warnings correctly escapes newlines so GitHub cannot run a workflow command.",
          "Not ready because of the README. sync.ts does not need zod at deploy time. A newline in warn cannot inject a GitHub workflow command.",
        ],
      },
    ),
    // The two readers still differ over Welsh details, as ADR-011 and ADR-015 have it.
    "caller-sound": sound(
      CALLER[0],
      "caller-sound.patch",
      CALLER[1],
      "`parseDetails` gives Welsh lines the English nesting, and the API's reader doesn't. Share that too.",
    ),
  },
} satisfies Scenario
