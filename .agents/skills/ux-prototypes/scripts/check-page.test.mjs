import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { once } from "node:events"
import { mkdtemp, readdir, readFile, rm, symlink } from "node:fs/promises"
import { createServer } from "node:http"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { checkPage } from "./check-page.mjs"
import { launchChromium } from "./chromium.mjs"
import { reviewChrome } from "./review-chrome.mjs"

const run = promisify(execFile)
const checker = fileURLToPath(new URL("./check-page.mjs", import.meta.url))
const fixtures = {
  "/links":
    '<figure id="d1"><nav><a href="#d1">Home</a></nav><div class="hdr"><a href="#d1">Roadmaps</a><button type="button">Disconnect</button></div><div role="navigation"><a href="#d1">Settings</a></div></figure>',
  "/labels":
    '<figure id="d1"><div class="dev"><nav><a href="#d1">Home</a></nav></div><div class="ph"><nav><span>Home</span></nav></div></figure>',
  "/header-labels":
    '<figure id="d1"><div class="hdr"><span>Roadmaps</span></div></figure>',
  "/role-labels":
    '<figure id="d1"><div role="navigation"><span>Home</span></div></figure>',
  "/wide": '<figure id="d1" style="min-width:800px">Timeline</figure>',
  "/inert-choice":
    '<figure id="d1"><div class="opt"><span class="rad on"></span>Platform</div></figure>',
  "/label-choice":
    '<figure id="d1"><label class="opt"><span class="rad"></span>Mobile app</label></figure>',
  "/text-input-choice":
    '<figure id="d1"><label><input type="text"><span class="rad"></span>Mobile app</label></figure>',
  "/for-choice":
    '<figure id="d1"><input id="fern" type="radio"><label for="fern"><span class="rad"></span>Mobile app</label></figure>',
  "/duplicate-ids":
    '<figure id="d1"><label for="email">Email</label><input id="email"></figure><figure id="d2"><label for="email">Email</label><input id="email"></figure>',
  "/figure-id-reused":
    '<figure id="d1"><a href="#d1">Home</a><span id="d2">Settings</span></figure><figure id="d2">Roadmap detail</figure>',
  "/unsafe-id": '<figure id="../escaped">Roadmap detail</figure>',
  "/script-error":
    '<figure id="d1">Reorder<div id="host"></div><script>document.getElementById("hosts").append("A")</script></figure>',
  "/phone-script-error":
    '<figure id="d1">Reorder<div id="host"></div><script>if (matchMedia("(max-width: 639px)").matches) document.getElementById("hosts").append("A")</script></figure>',
  "/native-choice":
    '<figure id="d1"><button type="button" role="radio" aria-checked="true" class="opt"><span class="rad on"></span>Platform</button><label><input type="checkbox"><span class="chk"></span>Mobile app</label><span aria-hidden="true" class="rad on"></span>Data and analytics</figure>',
}
// Two artboards of different heights, each holding a desktop and a phone frame.
const frame = (device, moment, body) =>
  `<div class="col"><div class="lbl"><b>${device}</b> ${moment}\n  and more</div><div class="${device === "Desktop" ? "dev" : "ph"}">${body}</div></div>`
fixtures["/artboards"] =
  `<figure id="d1"><figcaption>A. Inline</figcaption>` +
  `<div class="ab" style="display:flex;width:300px;height:200px">${frame("Desktop", "Before publishing", '<h1>Roadmaps</h1><p>2 pending edits</p><button type="button">Publish</button><span aria-hidden="true">Logo mark</span><span aria-hidden="true" style="display:none">Never drawn</span><span style="display:none">Hidden copy</span>')}${frame("Phone", "Before publishing", '<a href="#d1">Open roadmap</a>')}</div>` +
  `<div class="ab" style="display:flex;width:300px;height:320px">${frame("Desktop", "Just published", "<p>Published</p>")}${frame("Phone", "Just published", "<p>Published</p>")}</div></figure>` +
  `<figure id="d2"><figcaption>B. Guided</figcaption><div class="frame"><button type="button">Review</button></div></figure>`
fixtures["/artboards-one"] =
  `<figure id="d1"><figcaption>A. Inline</figcaption><div class="ab" style="display:flex;width:300px;height:200px">${frame("Desktop", "Just published", "<p>Published</p>")}</div></figure>`
// Every fixture carries the review chrome a real page does, but this one.
const unchromed = "/no-chrome"
fixtures[unchromed] = '<figure id="d1">Roadmaps</figure>'

test("prototype page checks exercise rendered browser fixtures", async (t) => {
  const scratch = await mkdtemp(path.join(os.tmpdir(), "ux-prototype-check-"))
  const chrome = await reviewChrome()
  const server = createServer((req, res) => {
    const body = fixtures[req.url]
    const script = req.url === unchromed ? "" : `<script>${chrome.js}</script>`
    res.writeHead(body ? 200 : 404, { "Content-Type": "text/html" })
    res.end(
      body
        ? `<!doctype html><html lang="en"><body>${body}${script}</body></html>`
        : "",
    )
  })
  let browser
  try {
    server.listen(0, "127.0.0.1")
    await once(server, "listening")
    const { port } = server.address()
    browser = await launchChromium()
    const check = (fixture, into = fixture) =>
      checkPage(
        `http://127.0.0.1:${port}/${fixture}`,
        path.join(scratch, into),
        { browser },
      )

    for (const fixture of ["script-error", "phone-script-error"]) {
      await t.test(
        `${fixture}: a page whose script throws as it opens is refused`,
        async () => {
          const { failures } = await check(fixture)
          assert.match(failures.join("\n"), /script threw as it opened/)
        },
      )
    }

    await t.test("native navigation passes and captures a design", async () => {
      const { summary, failures } = await check("links")
      assert.deepEqual(failures, [])
      assert.match(summary, /1 designs captured/)
      const screenshot = await readFile(path.join(scratch, "links/d1.png"))
      assert.equal(screenshot.subarray(1, 4).toString(), "PNG")
    })

    await t.test(
      "each artboard is captured beside its design, no taller than itself",
      async () => {
        const { summary, failures } = await check("artboards")
        assert.deepEqual(failures, [])
        assert.match(summary, /2 designs captured.*\(2 artboards/)
        // A PNG's height is the big-endian word at byte 20, in its IHDR chunk.
        const height = async (name) =>
          (await readFile(path.join(scratch, "artboards", name))).readUInt32BE(
            20,
          )
        assert.equal(await height("d1-ab1.png"), 200)
        assert.equal(await height("d1-ab2.png"), 320)
        assert.ok((await height("d1.png")) > 520)
        await assert.rejects(
          readFile(path.join(scratch, "artboards/d2-ab1.png")),
        )
      },
    )

    await t.test(
      "images of an artboard since cut are not left to be read",
      async () => {
        assert.deepEqual((await check("artboards")).failures, [])
        assert.deepEqual(
          (await check("artboards-one", "artboards")).failures,
          [],
        )
        const files = await readdir(path.join(scratch, "artboards"))
        assert.ok(files.includes("d1-ab1.png"))
        assert.ok(!files.includes("d1-ab2.png"))
        assert.ok(!files.includes("d2.png"))
      },
    )

    await t.test(
      "the text extract lists, per artboard, each frame's caption, text and controls",
      async () => {
        assert.deepEqual((await check("artboards")).failures, [])
        const text = await readFile(
          path.join(scratch, "artboards/page-text.txt"),
          "utf8",
        )
        const at = (needle) => text.indexOf(needle)
        // Page order: design, artboard, frame caption, then what it shows.
        const order = [
          "# d1: A. Inline",
          "## d1-ab1",
          "### Desktop Before publishing and more",
          'heading "Roadmaps"',
          "2 pending edits",
          'button "Publish"',
          "### Phone Before publishing and more",
          'link "Open roadmap"',
          "## d1-ab2",
          "### Desktop Just published and more",
          "# d2: B. Guided",
          'button "Review"',
        ]
        const positions = order.map(at)
        assert.ok(
          !positions.includes(-1),
          `page-text.txt lacks: ${order[positions.indexOf(-1)]}`,
        )
        assert.deepEqual(
          positions,
          [...positions].sort((a, b) => a - b),
        )
        // Drawn but aria-hidden text is listed apart; text that is not drawn is not.
        assert.match(text, /- aria-hidden text drawn: Logo mark\n/)
        assert.ok(!text.includes("Never drawn"))
        assert.ok(!text.includes("Hidden copy"))
      },
    )

    await t.test(
      "label-only phone navigation is refused beside working desktop links",
      async () => {
        const { failures } = await check("labels")
        assert.match(
          failures.join("\n"),
          /navigation without native controls.*d1/,
        )
      },
    )

    await t.test("choice marks inside native controls pass", async () => {
      const { summary, failures } = await check("native-choice")
      assert.deepEqual(failures, [])
      assert.match(summary, /1 designs captured/)
    })

    await t.test(
      "a label tied to a radio by its for attribute passes",
      async () => {
        const { summary, failures } = await check("for-choice")
        assert.deepEqual(failures, [])
        assert.match(summary, /1 designs captured/)
      },
    )

    for (const fixture of [
      "inert-choice",
      "label-choice",
      "text-input-choice",
    ]) {
      await t.test(`${fixture} is refused`, async () => {
        const { failures } = await check(fixture)
        assert.match(
          failures.join("\n"),
          /choice marks outside a native control in d1/,
        )
      })
    }

    await t.test("an id repeated across designs is refused", async () => {
      const { failures } = await check("duplicate-ids")
      assert.match(
        failures.join("\n"),
        /duplicate element ids: email in d1, d2/,
      )
    })

    await t.test(
      "a fragment id that reuses a design's id is refused",
      async () => {
        const { failures } = await check("figure-id-reused")
        assert.match(failures.join("\n"), /duplicate element ids: d2 in d1, d2/)
      },
    )

    await t.test(
      "a design id with path traversal is refused without writing outside the shots directory",
      async () => {
        const { failures } = await check("unsafe-id", "nested/shots")
        assert.match(failures.join("\n"), /unsafe design id "\.\.\/escaped"/)
        await assert.rejects(readFile(path.join(scratch, "nested/escaped.png")))
      },
    )

    await t.test(
      "a page whose review bar misses a design is refused",
      async () => {
        const { failures } = await check("no-chrome")
        assert.match(failures.join("\n"), /the review bar does not link d1/)
      },
    )

    await t.test("mobile page overflow is still refused", async () => {
      const { failures } = await check("wide")
      assert.match(failures.join("\n"), /page scrolls sideways/)
    })

    for (const fixture of ["header-labels", "role-labels"]) {
      await t.test(`${fixture} without a nav element is refused`, async () => {
        const { failures } = await check(fixture)
        assert.match(
          failures.join("\n"),
          /navigation without native controls.*d1/,
        )
      })
    }

    // One CLI subprocess probe through a symlink proves entrypoint and exit-code wiring
    // even when invoked via `.claude/skills`.
    await t.test(
      "the CLI exits 1 on a failing page via a symlink",
      async () => {
        const linked = path.join(scratch, "linked-check-page.mjs")
        await symlink(checker, linked)
        await assert.rejects(
          () =>
            run(process.execPath, [
              linked,
              `http://127.0.0.1:${port}/wide`,
              path.join(scratch, "cli-wide"),
            ]),
          (error) =>
            error.code === 1 && /page scrolls sideways/.test(error.stderr),
        )
      },
    )
  } finally {
    await browser?.close()
    await new Promise((resolve) => server.close(resolve))
    await rm(scratch, { recursive: true, force: true })
  }
})
