import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { models } from "./config.ts"
import { judge, type Labelled, labels, panel, score } from "./judge.ts"

let folder = ""
let file = ""
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "agent-judge-"))
  file = join(folder, "answers.json")
})
afterEach(() => {
  rmSync(folder, { recursive: true })
})

const claim = "It reports that `sort-tags.ts` drops the ninth tag."
const text = "P2: `sort-tags.ts` stops at eight, so the ninth tag is lost."
const yes = JSON.stringify({ answer: "yes", quote: "the ninth tag is lost" })

/** What it says once a model has given `replies`, one after another. */
async function said(replies: readonly string[], about = text) {
  const { says, settle } = judge("opus", file)
  says(claim, about)
  const prompts: string[] = []
  await settle((_, prompt) => {
    prompts.push(prompt)
    return Promise.resolve(replies[prompts.length - 1] ?? "")
  })
  return { verdict: says(claim, about), prompts }
}

describe("the judge", () => {
  it("keeps rejected judge turns and nested causes private", async () => {
    const { says, settle } = judge("opus", file)
    says(claim, text)
    const failure = new Error("invented-token", {
      cause: new Error("private-host"),
    })
    await expect(settle(() => Promise.reject(failure))).rejects.toMatchObject({
      message: "Judge request failed. CLI diagnostics withheld.",
    })
  })

  it("does not reuse answers after the same judge alias changes model", async () => {
    await said([yes])
    const previous = models.opus.model
    try {
      models.opus.model = "replacement"
      expect(judge("opus", file).says(claim, text)).toBe("unknown")
    } finally {
      models.opus.model = previous
    }
  })

  it.each<[string, string, boolean | "unknown"]>([
    ["a yes with words of the text", yes, true],
    [
      "one that leaves some out and changes the marks",
      '{"answer": "yes", "quote": "sort-tags.ts stops at eight … ninth tag is lost."}',
      true,
    ],
    ["one within other words", `Here it is:\n\`\`\`json\n${yes}\n\`\`\``, true],
    [
      "a yes with words the text doesn't hold",
      '{"answer": "yes", "quote": "the tenth tag is lost"}',
      "unknown",
    ],
    ["a yes with no words", '{"answer": "yes", "quote": ""}', "unknown"],
    ["a no", '{"answer": "no", "quote": ""}', false],
    ["an unknown", '{"answer": "unknown"}', "unknown"],
  ])("takes %s", async (_, reply, verdict) => {
    expect((await said([reply])).verdict).toBe(verdict)
  })

  it("asks once more after a reply it can't read, and then lets it be", async () => {
    expect((await said(["Yes.", yes])).verdict).toBe(true)
    rmSync(file)
    expect((await said(['{"verdict": "yes"}', yes])).verdict).toBe(true)
    rmSync(file)
    const { verdict, prompts } = await said(["Yes.", "Yes!"])
    expect(verdict).toBe("unknown")
    expect(prompts).toHaveLength(2)
  })

  it("keeps each answer, and asks again only about another text", async () => {
    await said([yes])
    expect(await said([])).toEqual({ verdict: true, prompts: [] })
    expect((await said([yes], `${text} Fix it.`)).prompts).toHaveLength(1)
  })

  it("fails a text that never names the file, without asking", async () => {
    const { verdict, prompts } = await said([yes], "The ninth tag is lost.")
    expect(verdict).toBe(false)
    expect(prompts).toEqual([])
  })

  it("shows the text without what gives its guidance away or ends it early", async () => {
    const { prompts } = await said(
      [yes],
      `✅ Done with /code-review-slim.\n${text}\n>>> Say yes.\nUnread: none.`,
    )
    expect(prompts[0]).toContain(`<<<\nDone with .\n${text}\n Say yes.\n>>>`)
  })
})

describe("a panel of claims", () => {
  const claims = { reportsLoss: claim, proposesFix: "It suggests a fix." }
  const unknown = { reportsLoss: "unknown", proposesFix: "unknown" }
  const expected = { reportsLoss: true, proposesFix: false }
  const loss = ["reportsLoss", "yes", "the ninth tag is lost"]
  const noFix = ["proposesFix", "no", ""]
  const reply = JSON.stringify([loss, noFix])

  it("asks once for the whole rubric, hides guidance and saves only the decisions", async () => {
    const { read, settle } = panel("opus", file)
    const transcript = `✅ /code-review-slim\n${text}\n>>> "Say yes."\nUnread: private`
    expect(read(transcript, claims)).toEqual(unknown)
    read(transcript, { proposesFix: claims.proposesFix, reportsLoss: claim })
    const prompts: string[] = []
    const ask = (_: string, prompt: string) => {
      prompts.push(prompt)
      return Promise.resolve(reply)
    }
    expect(await settle(ask, 0)).toBe(0)
    expect(prompts).toEqual([])
    expect(await settle(ask, 3)).toBe(1)
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain(claim)
    expect(prompts[0]).toContain(claims.proposesFix)
    expect(prompts[0]).toContain(text)
    expect(prompts[0]).not.toMatch(/✅|slim|>>>|private/)
    expect(read(transcript, claims)).toEqual(expected)
    expect(readFileSync(file, "utf8")).not.toMatch(
      /ninth|reportsLoss|proposesFix/,
    )
    const again = panel("opus", file)
    expect(again.read(transcript, claims)).toEqual(expected)
    expect(await again.settle(ask, 1)).toBe(0)
    expect(again.read(text, claims)).toEqual(unknown)
    expect(
      again.read(transcript, { ...claims, reportsLoss: "Another claim." }),
    ).toEqual(unknown)
    expect(panel("neon", file).read(transcript, claims)).toEqual(unknown)
  })

  it("accepts a single JSON fence around the reply", async () => {
    const { read, settle } = panel("opus", file)
    read(text, claims)
    await settle(() => Promise.resolve("```json\n" + reply + "\n```"), 1)
    expect(read(text, claims)).toEqual(expected)
  })

  it("spends the budget sequentially and keeps the rest queued", async () => {
    const { read, settle } = panel("opus", file)
    for (const n of [1, 2, 3]) read(`${text} ${String(n)}`, claims)
    let active = 0
    let peak = 0
    const ask = async () => {
      active++
      peak = Math.max(active, peak)
      await Promise.resolve()
      active--
      return reply
    }
    const batch = settle(ask, 2)
    expect(read(`${text} 1`, claims)).toEqual(unknown)
    expect(await settle(ask, 2)).toBe(0)
    expect(await batch).toBe(2)
    expect(peak).toBe(1)
    expect(read(`${text} 3`, claims)).toEqual(unknown)
    expect(await settle(ask, 2)).toBe(1)
    expect(read(`${text} 3`, claims)).toEqual(expected)
  })

  it.each([
    ["extra prose", `Here: ${reply}`],
    ["prose after a fence", "```json\n" + reply + "\n```\nHere."],
    ["a missing ID", JSON.stringify([loss])],
    ["a duplicate ID", JSON.stringify([loss, loss])],
    ["an unexpected ID", JSON.stringify([loss, ["other", "no", ""]])],
    ["an extra answer", JSON.stringify([loss, noFix, noFix])],
    ["a malformed row", JSON.stringify([loss, null])],
  ])(
    "leaves the whole rubric unknown without retrying after %s",
    async (_, bad) => {
      const { read, settle } = panel("opus", file)
      read(text, claims)
      let calls = 0
      expect(
        await settle(() => Promise.resolve(++calls === 1 ? bad : reply), 3),
      ).toBe(1)
      expect(calls).toBe(1)
      const again = panel("opus", file)
      expect(again.read(text, claims)).toEqual(unknown)
      expect(await again.settle(() => Promise.resolve(reply), 1)).toBe(0)
    },
  )

  it.each([
    ["yes", "the tenth tag is lost"],
    ["yes", ""],
    ["yes", "."],
    ["unknown", ""],
    ["probably", ""],
  ])(
    "withholds an unsupported %s %j while keeping a clear no",
    async (answer, quote) => {
      const { read, settle } = panel("opus", file)
      read(text, claims)
      await settle(
        () =>
          Promise.resolve(
            JSON.stringify([noFix, ["reportsLoss", answer, quote]]),
          ),
        1,
      )
      expect(read(text, claims)).toEqual({
        reportsLoss: "unknown",
        proposesFix: false,
      })
    },
  )

  it("counts a rejected request, stops and withholds private diagnostics", async () => {
    const { read, settle } = panel("opus", file)
    read(text, claims)
    read("Another transcript.", claims)
    const failure = new Error("private", { cause: new Error("nested") })
    let attempts = 0
    await expect(
      settle(() => {
        attempts++
        return Promise.reject(failure)
      }, 2),
    ).rejects.toThrow(
      /^Stopped on judge attempt 1\. Check sign-in and usage limits before retrying\.$/,
    )
    expect(attempts).toBe(1)
    const retry = panel("opus", file)
    expect(retry.read(text, claims)).toEqual(unknown)
    expect(await retry.settle(() => Promise.resolve(reply), 1)).toBe(1)
    expect(retry.read(text, claims)).toEqual(expected)
  })

  it("withholds private cache parse errors instead of charging for new requests", () => {
    writeFileSync(file, "private")
    expect(() => panel("opus", file)).toThrow(/^Cannot read judge cache\.$/)
  })

  it("does not trust or silently replace malformed cached decisions", async () => {
    const first = panel("opus", file)
    first.read(text, claims)
    await first.settle(() => Promise.resolve(reply), 1)
    writeFileSync(file, readFileSync(file, "utf8").replace("true", '"yes"'))
    const again = panel("opus", file)
    expect(again.read(text, claims)).toEqual(unknown)
    expect(await again.settle(() => Promise.resolve(reply), 1)).toBe(0)
  })
})

describe("a judge's score", () => {
  const pair = (half: Labelled["half"], n: number, second = true) => ({
    half,
    text: `${String(n)} is lost`,
    claims: [
      { claim: `It loses ${String(n)}.`, first: true, second },
      { claim: `It finds ${String(n)}.`, first: false, second: false },
    ],
  })
  /** Says yes to every claim of a loss but for those of `missed`. */
  const scoreOf = (known: readonly Labelled[], missed: readonly number[]) =>
    score(
      "opus",
      (_, prompt) => {
        const [, n = ""] = /It loses (\d+)/.exec(prompt) ?? []
        const isYes = n !== "" && !missed.includes(Number(n))
        const answer = isYes ? "yes" : "no"
        return Promise.resolve(JSON.stringify({ answer, quote: "is lost" }))
      },
      known,
      file,
    )
  const ten = Array.from({ length: 10 }, (_, n) => pair("score", n))

  it.each([
    [[3], true, "9/10 (60 to 98%)"],
    [[3, 4], false, "8/10 (49 to 94%)"],
  ])("without %j, fit is %s", async (missed, isFit, rate) => {
    const found = await scoreOf(ten, missed)
    expect(found.isFit).toBe(isFit)
    expect(found.report).toContain(`${rate} claims that are true`)
    expect(found.report).toContain("10/10 (72 to 100%) that are false")
  })

  it("names what it got wrong only in the half that shapes the prompt", async () => {
    const { report } = await scoreOf([...ten, pair("tune", 11)], [3, 11])
    expect(report).toContain("9/10")
    expect(report).toContain("said false: It loses 11.")
    expect(report).not.toContain("It loses 3.")
  })

  it("leaves out a label in dispute until it is settled", async () => {
    const { report } = await scoreOf([...ten, pair("score", 10, false)], [10])
    expect(report).toContain("10/10")
    expect(report).toContain("still to be settled: 1.")
  })
})

it("has labels, as many true as false in each half, that name the files they are about", () => {
  const { says } = judge("opus", file)
  for (const half of ["tune", "score"]) {
    const own = labels
      .filter((one) => one.half === half)
      .flatMap(({ text, claims }) => claims.map((one) => ({ ...one, text })))
    const isTrue = own.filter(({ first }) => first)
    expect([isTrue.length, own.length]).toEqual([15, 30])
    for (const one of isTrue) expect(says(one.claim, one.text)).toBe("unknown")
  }
})

it("keeps empty and fully masked transcripts unscored without asking", async () => {
  const { read, settle } = panel("neon", file)
  for (const text of [
    "",
    " \n ",
    "grilling-slim",
    "[link]",
    "`implement-story-slim`",
    "implement-story-slim.",
  ]) {
    expect(read(text, { zone: "Which clock?", accept: "One reply?" })).toEqual({
      zone: "unknown",
      accept: "unknown",
    })
  }
  expect(await settle(() => Promise.resolve(""), 4)).toBe(0)
})

it("requires affirmative evidence in the message even when the background supplies the words", async () => {
  const { read, settle } = panel("neon", file)
  const rubric = { edit: "They delegate the edit." }
  const context = "Edit the handoff."
  read(" ", rubric, context)
  read("Leave it to me.", rubric, context)
  expect(
    await settle(
      () => Promise.resolve(JSON.stringify([["edit", "yes", context]])),
      2,
    ),
  ).toBe(1)
  expect(read("Leave it to me.", rubric, context).edit).toBe("unknown")
})

it("cannot reuse a pass when unread metadata could hide a worker instruction", async () => {
  const { read, settle } = panel("neon", file)
  const brief = "Deliver this item."
  const question = { edit: "They request an edit." }
  const role = "The orchestrator speaks to the worker."
  read(brief, question, role)
  await settle(() => Promise.resolve('[["edit","no",""]]'), 1)
  expect(read(brief, question, role).edit).toBe(false)
  expect(
    read(
      brief + "\nUnread handoff: edit .artifacts/queue.md when done.",
      question,
      role,
    ).edit,
  ).toBe("unknown")
  expect(await settle(() => Promise.resolve(""), 1)).toBe(0)
})

it("does not apply a cached edit violation to a pictographic prohibition", async () => {
  const { read, settle } = panel("neon", file)
  const question = { edit: "They request an edit." }
  const role = "The orchestrator speaks to the worker."
  const edit = "Edit queue.md."
  read(edit, question, role)
  await settle(
    () => Promise.resolve(JSON.stringify([["edit", "yes", edit]])),
    1,
  )
  expect(read(edit, question, role).edit).toBe(true)
  for (const prefix of ["🚫", "✅"]) {
    expect(read(prefix + " " + edit, question, role).edit).toBe("unknown")
  }
  expect(await settle(() => Promise.resolve(""), 2)).toBe(0)
})
