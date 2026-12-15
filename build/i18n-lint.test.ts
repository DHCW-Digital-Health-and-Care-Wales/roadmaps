import { ESLint } from "eslint"
import tseslint from "typescript-eslint"
import { describe, expect, it } from "vitest"

import { noLiteralStringsInSvelte, svelteParser } from "../eslint.base.ts"

const eslint = new ESLint({
  cwd: import.meta.dirname,
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ["**/*.svelte"],
      languageOptions: {
        parser: svelteParser,
        parserOptions: { parser: tseslint.parser },
      },
    },
    noLiteralStringsInSvelte({
      ignores: ["src/**/*.test.*", "src/test/**", "src/components/ui/**"],
    }),
  ],
})

async function lint(code: string, filePath = "src/components/example.svelte") {
  const [result] = await eslint.lintText(code, { filePath })
  return (result?.messages ?? []).map((message) => ({
    ruleId: message.ruleId,
    message: message.message,
  }))
}

describe("i18n/no-literal-string", () => {
  it.each([
    ["English template text", "<p>Hello world</p>", "Hello world"],
    ["Welsh text with ŵ and ŷ", "<p>Dŵr a tŷ</p>", "Dŵr a tŷ"],
    ["a single Welsh accented letter", "<p>ŵ</p>", "ŵ"],
    ["a single Welsh circumflex y", "<p>ŷ</p>", "ŷ"],
    [
      "an SVG title element",
      "<svg><title>Chart title</title></svg>",
      "Chart title",
    ],
    [
      "a literal aria-label",
      '<button type="button" aria-label="Close"></button>',
      "Close",
    ],
    [
      "a literal aria-description",
      '<div aria-description="Details"></div>',
      "Details",
    ],
    [
      "a literal aria-roledescription",
      '<section aria-roledescription="Slide"></section>',
      "Slide",
    ],
    [
      "a literal aria-valuetext",
      '<div aria-valuetext="Half full"></div>',
      "Half full",
    ],
    [
      "a literal aria-placeholder",
      '<div aria-placeholder="Enter name"></div>',
      "Enter name",
    ],
    [
      "a literal <meta name='description'> content",
      '<svelte:head><meta name="description" content="Product roadmaps" /></svelte:head>',
      "Product roadmaps",
    ],
    [
      "a literal <meta property='og:description'> content",
      '<svelte:head><meta property="og:description" content="Public summary" /></svelte:head>',
      "Public summary",
    ],
    [
      "a literal <input type='submit'> value",
      '<input type="submit" value="Save" />',
      "Save",
    ],
    [
      "a literal <input type='button'> value",
      '<input type="button" value="Click me" />',
      "Click me",
    ],
    [
      "a literal <input type='reset'> value",
      '<input type="reset" value="Reset form" />',
      "Reset form",
    ],
    [
      "a literal string passed to {@render}",
      '{@render heading("Literal")}',
      "Literal",
    ],
    [
      "a literal string passed to optional {@render}",
      '{@render heading?.("Save changes")}',
      "Save changes",
    ],
    [
      "a Welsh lowercase literal passed to {@render}",
      '{@render heading("dŵr")}',
      "dŵr",
    ],
    [
      "a literal user-facing attribute in a spread object",
      '<button type="button" {...{ "aria-label": "Literal" }}></button>',
      "Literal",
    ],
    [
      "a conditional spread object with a literal title",
      '<button type="button" {...(active ? { title: "Close dialog" } : {})}></button>',
      "Close dialog",
    ],
    [
      "a literal title attribute",
      '<abbr title="Digital Health"></abbr>',
      "Digital Health",
    ],
    ["a literal alt attribute", '<img alt="Logo" />', "Logo"],
    [
      "a literal placeholder attribute",
      '<input placeholder="Search" />',
      "Search",
    ],
    ["a literal label attribute", '<optgroup label="Now"></optgroup>', "Now"],
    [
      "mixed text and mustache in a user-facing attribute",
      '<button type="button" title="Save {name}"></button>',
      "Save",
    ],
    [
      "a mustache conditional string",
      '<p>{active ? "Open" : t("closed")}</p>',
      "Open",
    ],
    ["a mustache logical && string", '<p>{active && "Shown"}</p>', "Shown"],
    [
      "a mustache logical || fallback",
      '<p>{label || "Fallback"}</p>',
      "Fallback",
    ],
    [
      "a mustache nullish coalescing fallback",
      '<p>{label ?? "Untitled"}</p>',
      "Untitled",
    ],
    ["a mustache string concatenation", '<p>{"Prefix " + label}</p>', "Prefix"],
    [
      "a mustache template literal with words",
      "<p>{`Hello ${name}`}</p>",
      "Hello",
    ],
    [
      "a literal nested inside a template literal expression",
      '<p>{`${active ? "Yes" : t("no")}`}</p>',
      "Yes",
    ],
    [
      "a TypeScript-cast literal in a mustache",
      '<script lang="ts"></script><p>{"Draft" as string}</p>',
      "Draft",
    ],
    [
      "a TypeScript satisfies literal in a mustache",
      '<script lang="ts"></script><p>{"Live" satisfies string}</p>',
      "Live",
    ],
    [
      "a mustache conditional in aria-label",
      '<button type="button" aria-label={active ? "Hide" : t("show")}></button>',
      "Hide",
    ],
  ])("reports %s", async (_name, code, expectedText) => {
    const messages = await lint(code)
    expect(messages).toEqual([
      {
        ruleId: "i18n/no-literal-string",
        message: expect.stringContaining(expectedText) as string,
      },
    ])
  })

  it("reports both branches when a conditional has two literal strings", async () => {
    const messages = await lint('<p>{active ? "Open" : "Closed"}</p>')
    expect(messages.map((m) => m.ruleId)).toEqual([
      "i18n/no-literal-string",
      "i18n/no-literal-string",
    ])
  })

  it.each([
    ["whitespace and punctuation", "<p> : , / · • — ( ) &nbsp;&mdash; </p>"],
    ["digits and symbols", "<p>123 + 45 = 168%</p>"],
    ["a translation call", '<p>{t("roadmaps.heading")}</p>'],
    ["a localise call with a language code", '<p>{localise(title, "cy")}</p>'],
    [
      "a string literal in a conditional test",
      '<p>{status === "open" ? t("open") : t("closed")}</p>',
    ],
    [
      "a string literal on the left of &&",
      '<p>{kind === "warn" && t("warn")}</p>',
    ],
    [
      "a template literal with only punctuation and calls",
      "<p>{`${t('a')} / ${t('b')}`}</p>",
    ],
    [
      "non-user-facing attributes",
      '<a lang="en" class="btn" data-testid="save" href="/roadmaps" role="link" target="_blank"></a>',
    ],
    [
      "dynamic strings in non-user-facing attributes",
      '<div class={active ? "open" : "closed"} data-state={active ? "on" : "off"}></div>',
    ],
    [
      "strings inside <script>",
      '<script lang="ts">const greeting = "Hello world"</script><p>{t("ok")}</p>',
    ],
    [
      "strings inside <style>",
      '<p>{t("ok")}</p><style>.a::before { content: "Hello"; }</style>',
    ],
    ["HTML comments", "<!-- Hello world -->"],
    [
      "shorthand user-facing attribute",
      '<script lang="ts">const title = t("heading")</script><div {title}></div>',
    ],
    [
      "technical <meta> content attributes",
      '<svelte:head><meta property="og:type" content="website" /><meta name="twitter:card" content="summary" /><meta name="robots" content="noindex" /></svelte:head>',
    ],
    [
      "dynamic <meta name='description'> content",
      '<svelte:head><meta name="description" content={meta.description} /><meta property="og:description" content={meta.description} /></svelte:head>',
    ],
    [
      "non-button <input> literal values",
      '<input type="hidden" value="csrf" /><input type="radio" value="admin" />',
    ],
    [
      "enum/mode identifier token in {@render}",
      '{@render navigation("full", openNavigation)}',
    ],
    ["translated argument in {@render}", '{@render heading(t("page.title"))}'],
    [
      "non-user-facing keys in a spread object",
      '<div {...{ class: "open", "data-state": "active" }}></div>',
    ],
  ])("allows %s", async (_name, code) => {
    expect(await lint(code)).toEqual([])
  })

  it.each([
    "src/components/example.test.svelte",
    "src/test/helper.svelte",
    "src/components/ui/dialog.svelte",
  ])("exempts %s", async (filePath) => {
    expect(await lint("<p>Literal copy</p>", filePath)).toEqual([])
  })
})
