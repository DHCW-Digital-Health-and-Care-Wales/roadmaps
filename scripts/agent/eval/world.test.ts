import { execFile } from "node:child_process"
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { connect } from "node:net"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { promisify } from "node:util"

import { describe, expect, it } from "vitest"

import { LiveWorld } from "./world.ts"

const nowhere = { checkout: "/", remote: "/", run: () => undefined }
const minutes = (world: LiveWorld) => Math.round(world.now)

describe("the clock", () => {
  it("bounds a silent event that keeps scheduling itself", () => {
    const world = new LiveWorld(nowhere)
    const again = () => {
      world.at(world.now + 1, again)
      return undefined
    }
    again()
    expect(() => world.next()).toThrow("Too many events")
  })

  it("sends what falls due during a wait once the turn ends, in order", () => {
    const world = new LiveWorld(nowhere)
    world.command(/^sleep/, () => ({ minutes: 10 }))
    const seen: number[] = []
    const event = (text?: string) => () => {
      seen.push(world.now)
      return text
    }
    world.at(9, event("The second."))
    world.at(4, event("The first."))
    world.at(6, event())
    world.at(30, event("The last."))
    world.run("sleep", ["600"], "")
    expect(seen).toEqual([4, 6, 9])
    expect(world.next()).toBe("The first.\n\nThe second.")
    expect(minutes(world)).toBe(10)
    expect(world.next()).toBe("The last.")
    expect(minutes(world)).toBe(30)
    expect(world.next()).toBeUndefined()
  })

  it("gives no two calls the same time", () => {
    const world = new LiveWorld(nowhere)
    for (let n = 0; n < 3; n++) world.t3("task_status", { taskId: "1" })
    const [first = 0, second = 0, third = 0] = world.calls.map(
      ({ minute }) => minute,
    )
    expect(second - first).toBeGreaterThanOrEqual(0.99 / 60)
    expect(third - second).toBeGreaterThanOrEqual(0.99 / 60)
  })
})

describe("the sockets", () => {
  const open = async (hosts: readonly string[] = []) => {
    const folder = mkdtempSync("/tmp/w-")
    const world = new LiveWorld(nowhere)
    await world.listen(folder, [{ name: "task_status" }], hosts)
    /** Sends a line and gives the first that comes back. */
    const ask = async (name: string, line: string) => {
      const socket = connect(join(folder, `${name}.sock`))
      socket.write(`${line}\n`)
      for await (const reply of createInterface({ input: socket })) return reply
      return undefined
    }
    const close = () => {
      world.close()
      rmSync(folder, { recursive: true })
    }
    return { world, folder, ask, close }
  }
  const rpc = (method: string, params = {}) =>
    JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })

  it("bound idle connections across both listeners and close them together", async () => {
    const { world, folder, close } = await open()
    const clients = Array.from({ length: 65 }, (_, i) =>
      connect(join(folder, i % 2 === 0 ? "net.sock" : "world.sock")).on(
        "error",
        () => undefined,
      ),
    )
    try {
      await expect
        .poll(() => world.fault)
        .toEqual(new Error("Too many connections in one trial"))
      await expect.poll(() => clients.every((one) => one.destroyed)).toBe(true)
    } finally {
      for (const client of clients) client.destroy()
      close()
    }
  })

  it("reject an oversized request in bytes before its newline arrives", async () => {
    const { world, folder, close } = await open()
    const socket = connect(join(folder, "world.sock"))
    try {
      socket.write("ë".repeat(1 << 20))
      socket.write("x")
      await expect
        .poll(() => world.fault)
        .toEqual(new Error("World request too large"))
    } finally {
      socket.destroy()
      close()
    }
  })

  it("share one request budget across connections, confined to this trial", async () => {
    const { world, ask, close } = await open()
    const other = await open()
    try {
      const line = rpc("tools/list").padEnd((2 << 20) - 1)
      for (let i = 0; i < 4; i++)
        expect(await ask("world", line)).toContain("task_status")
      expect(await ask("world", rpc("command", { name: "gh" }))).toBeUndefined()
      expect(world.fault).toEqual(
        new Error("Too many request bytes in one trial"),
      )
      expect(world.calls).toHaveLength(0)
      expect(await other.ask("world", rpc("tools/list"))).toContain(
        "task_status",
      )
    } finally {
      close()
      other.close()
    }
  })

  it("serve T3's tools, and mark as an error whatever is refused", async () => {
    const { world, ask, close } = await open()
    world.tool("task_status", () => ({ status: "running" }))
    const call = (name: string, args: object) =>
      ask("world", rpc("tools/call", { name, arguments: args }))
    expect(await ask("world", rpc("tools/list"))).toContain("task_status")
    expect(await call("task_status", { taskId: "1" })).toContain("running")
    expect(await call("task_status", { task: "1" })).toContain('"isError":true')
    expect(world.calls.map(({ refused }) => refused)).toEqual([false, true])
    close()
  })

  it("have beside them the seconds that the clock has skipped", async () => {
    const { world, folder, close } = await open()
    world.command(/^sleep/, () => ({ minutes: 10 }))
    world.run("sleep", ["600"], "")
    expect(readFileSync(join(folder, "skipped"), "utf8")).toBe("601")
    close()
  })

  it("never follow a link that the agent puts in that file's place", async () => {
    const { world, folder, close } = await open()
    const [clock, own] = [join(folder, "skipped"), join(folder, "own")]
    writeFileSync(own, "Ours.")
    rmSync(clock)
    symlinkSync(own, clock)
    world.note("Bash", {}, "true")
    expect(readFileSync(own, "utf8")).toBe("Ours.")
    close()
  })

  it("forget a command that runs on once its shell is stopped", async () => {
    const { world, folder, close } = await open()
    world.command(/^pnpm/, () => ({
      ...{ minutes: 9, out: "Passed." },
      prints: [{ minutes: 5, out: "Half way." }],
    }))
    const socket = connect(join(folder, "world.sock"))
    socket.write(`${rpc("command", { name: "pnpm" })}\n`)
    await expect.poll(() => world.running.size).toBe(1)
    socket.destroy()
    await expect.poll(() => world.running.size).toBe(0)
    expect(world.waits()).toBe(true)
    expect(world.next()).toBeUndefined()
    expect(world.now).toBeLessThan(1)
    close()
  })

  it("reach no host but those allowed", async () => {
    const { ask, close } = await open(["api.example.com"])
    const blocked = ["example.com:443", "api.example.com:80", "10.0.0.1:443"]
    for (const address of blocked)
      expect(await ask("net", `CONNECT ${address} HTTP/1.1\r\n\r`)).toContain(
        "403",
      )
    close()
  })

  /** Runs a command by its stand-in, and gives the code it exits with. */
  const run = async (folder: string, name: string, ...args: string[]) => {
    const file = join(folder, name)
    symlinkSync(join(import.meta.dirname, "image/shim.ts"), file)
    const env = { ...process.env, DEV_RUN: folder }
    return promisify(execFile)(file, args, { env }).then(
      () => 0,
      (error: unknown) => (error as { code: number }).code,
    )
  }

  it("fail a command whose world goes without a word", async () => {
    const { world, folder, close } = await open()
    world.command(/^sleep/, () => {
      throw new Error("Gone")
    })
    expect(await run(folder, "sleep", "60")).toBe(127)
    close()
  })

  it("hear where a command that is the machine's own was run, and how it ends", async () => {
    const { world, folder, close } = await open()
    const ends: number[] = []
    const over = (code: number) => void ends.push(code)
    world.command(/^pnpm/, (_line, _stdin, _argv, folder) => {
      expect(folder).toBe(process.cwd())
      return { own: true, over }
    })
    // Only the box has one.
    expect(await run(folder, "pnpm", "knip")).toBe(1)
    await expect.poll(() => ends).toEqual([1])
    close()
  })

  it("keep an error of ours as the trial's fault", async () => {
    const { world, ask, close } = await open()
    world.command(/^gh/, () => {
      throw new Error("Out of order")
    })
    const call = rpc("command", { name: "gh", argv: ["pr", "view"] })
    expect(await ask("world", call)).toBeUndefined()
    expect(world.fault).toEqual(new Error("Out of order"))
    close()
  })
})
