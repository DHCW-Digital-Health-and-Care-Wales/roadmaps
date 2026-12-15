import { createHash } from "node:crypto"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { Builder } from "@sveltejs/kit"
import { afterEach, describe, expect, it } from "vitest"

import { staticCspAdapter } from "./static-csp-adapter.ts"

const BOOT_BODY = `
  {
    __sveltekit_abc123 = { base: "", version: "1" };
    const element = document.currentScript.parentElement;
    import("/assets/immutable/entry/start.xyz.js").then(async (kit) => {
      kit.init(__sveltekit_abc123);
      const app = await import("/assets/immutable/entry/app.def.js");
      kit.start(app, element);
    });
  }
`

const EXPECTED_MODULE = [
  'import * as kit from "/assets/immutable/entry/start.xyz.js";',
  'import * as app from "/assets/immutable/entry/app.def.js";',
  "",
  'const config = { base: "", version: "1" };',
  "globalThis.__sveltekit_abc123 = config;",
  "kit.init(config);",
  "",
  'const element = document.getElementById("root");',
  "if (!element) {",
  '  throw new Error("Missing #root mount element");',
  "}",
  "await kit.start(app, element);",
  "",
].join("\n")

const EXPECTED_HASH = createHash("sha256")
  .update(EXPECTED_MODULE)
  .digest("hex")
  .slice(0, 8)

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "static-csp-adapter-"))
  tempDirs.push(dir)
  return dir
}

function makeFakeBuilder(html: string, base = ""): Builder {
  const noopLog = Object.assign(() => undefined, {
    success: () => undefined,
    error: () => undefined,
    warn: () => undefined,
    minor: () => undefined,
    info: () => undefined,
  })

  return {
    config: {
      appDir: "assets",
      paths: { base },
      router: { type: "hash" },
    },
    routes: [],
    log: noopLog,
    generateEnvModule: () => undefined,
    writeClient: (dest: string) => {
      mkdirSync(dest, { recursive: true })
      return []
    },
    writePrerendered: (dest: string) => {
      mkdirSync(dest, { recursive: true })
      writeFileSync(join(dest, "index.html"), html, "utf8")
      return ["index.html"]
    },
  } as unknown as Builder
}

function sampleHtml(bodyInner: string, headExtra = ""): string {
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '  <script src="/theme-init.js"></script>',
    headExtra,
    "</head>",
    "<body>",
    `  <div id="root">${bodyInner}</div>`,
    "</body>",
    "</html>",
  ].join("\n")
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

describe("staticCspAdapter", () => {
  it.each([
    {
      base: "",
      expectedSrc: `/assets/immutable/entry/boot.${EXPECTED_HASH}.js`,
    },
    {
      base: "/roadmaps",
      expectedSrc: `/roadmaps/assets/immutable/entry/boot.${EXPECTED_HASH}.js`,
    },
  ])(
    "extracts the single inline boot script into a hashed external ES module (base=$base)",
    async ({ base, expectedSrc }) => {
      const dir = makeTempDir()
      const html = sampleHtml(`<script>${BOOT_BODY}</script>`)

      await staticCspAdapter({ dir }).adapt(makeFakeBuilder(html, base))

      const writtenHtml = readFileSync(join(dir, "index.html"), "utf8")
      const writtenScript = readFileSync(
        join(dir, "assets", "immutable", "entry", `boot.${EXPECTED_HASH}.js`),
        "utf8",
      )

      expect(writtenScript).toBe(EXPECTED_MODULE)
      expect(writtenHtml).toContain(
        `<script type="module" src="${expectedSrc}"></script>`,
      )
      expect(writtenHtml).toContain('<script src="/theme-init.js"></script>')
      expect(writtenHtml).not.toContain("__sveltekit_abc123")
    },
  )

  it("fails closed when the inline boot script format is unrecognised", async () => {
    const dir = makeTempDir()
    const html = sampleHtml("<script>window.__unknown = true</script>")

    await expect(
      staticCspAdapter({ dir }).adapt(makeFakeBuilder(html)),
    ).rejects.toThrow(/unrecognised SvelteKit boot script/i)
  })

  it("fails closed when index.html has no inline script", async () => {
    const dir = makeTempDir()
    const html = sampleHtml("")

    await expect(
      staticCspAdapter({ dir }).adapt(makeFakeBuilder(html)),
    ).rejects.toThrow(/expected exactly 1 inline <script>.*found 0/i)
  })

  it("fails closed when index.html has more than one inline script", async () => {
    const dir = makeTempDir()
    const html = sampleHtml(
      `<script>${BOOT_BODY}</script><script>window.__extra = 1</script>`,
    )

    await expect(
      staticCspAdapter({ dir }).adapt(makeFakeBuilder(html)),
    ).rejects.toThrow(/expected exactly 1 inline <script>.*found 2/i)
  })

  it("fails closed when index.html contains an inline <style> tag", async () => {
    const dir = makeTempDir()
    const html = sampleHtml(
      `<script>${BOOT_BODY}</script>`,
      "<style>body { color: red; }</style>",
    )

    await expect(
      staticCspAdapter({ dir }).adapt(makeFakeBuilder(html)),
    ).rejects.toThrow(/inline <style> tag found/i)
  })

  it.each([
    { label: "space in end tag", closeTag: "</script >" },
    { label: "tab and newline in end tag", closeTag: "</script\t\n>" },
  ])(
    "extracts the inline boot script when its end tag has whitespace ($label)",
    async ({ closeTag }) => {
      const dir = makeTempDir()
      const html = sampleHtml(`<script>${BOOT_BODY}${closeTag}`)

      await staticCspAdapter({ dir }).adapt(makeFakeBuilder(html))

      const writtenHtml = readFileSync(join(dir, "index.html"), "utf8")
      expect(writtenHtml).toContain(
        `<script type="module" src="/assets/immutable/entry/boot.${EXPECTED_HASH}.js"></script>`,
      )
      expect(writtenHtml).not.toContain("__sveltekit_abc123")
    },
  )

  it("fails closed when an extra inline script or style uses end-tag whitespace", async () => {
    const scriptDir = makeTempDir()
    const extraScriptHtml = sampleHtml(
      `<script>${BOOT_BODY}</script><script data-note="src=/not-src.js">window.__extra = 1</script >`,
    )
    await expect(
      staticCspAdapter({ dir: scriptDir }).adapt(
        makeFakeBuilder(extraScriptHtml),
      ),
    ).rejects.toThrow(/expected exactly 1 inline <script>.*found 2/i)

    const styleDir = makeTempDir()
    const styleWhitespaceHtml = sampleHtml(
      `<script>${BOOT_BODY}</script>`,
      "<style>body { color: red; }</style >",
    )
    await expect(
      staticCspAdapter({ dir: styleDir }).adapt(
        makeFakeBuilder(styleWhitespaceHtml),
      ),
    ).rejects.toThrow(/inline <style> tag found/i)
  })

  it("fails closed when an inline script is unclosed", async () => {
    const dir = makeTempDir()
    const html = sampleHtml(`<script>${BOOT_BODY}`)

    await expect(
      staticCspAdapter({ dir }).adapt(makeFakeBuilder(html)),
    ).rejects.toThrow(/unclosed inline <script>/i)
  })

  it("preserves UTF-16 offsets when HTML before the boot script contains characters whose toLowerCase expands (e.g. U+0130 İ)", async () => {
    const dir = makeTempDir()
    const html = sampleHtml(
      `<script>${BOOT_BODY}</script>`,
      "  <title>İstanbul</title>",
    )

    await staticCspAdapter({ dir }).adapt(makeFakeBuilder(html))

    const writtenHtml = readFileSync(join(dir, "index.html"), "utf8")
    const writtenScript = readFileSync(
      join(dir, "assets", "immutable", "entry", `boot.${EXPECTED_HASH}.js`),
      "utf8",
    )

    expect(writtenScript).toBe(EXPECTED_MODULE)
    expect(writtenHtml).toContain("<title>İstanbul</title>")
    expect(writtenHtml).toContain(
      `<div id="root"><script type="module" src="/assets/immutable/entry/boot.${EXPECTED_HASH}.js"></script></div>`,
    )
    expect(writtenHtml).not.toContain("__sveltekit_abc123")
  })
})
