import { spawn } from "node:child_process"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { expect, it, vi } from "vitest"

import { discard, output, trialFolder, unreached } from "./trial.ts"

it("counts stdout bytes on the host and rejects overflow instead of returning a prefix", async () => {
  await expect(output(spawn("cat"), "ŵŵ", 4)).resolves.toBe("ŵŵ")
  await expect(output(spawn("cat"), "ŵŵ", 3)).rejects.toThrow("Too much output")
})

it.each([".", "missing"])("treats a marker link to %s as present", (target) => {
  const dir = mkdtempSync(join(tmpdir(), "marker-"))
  try {
    expect(unreached(dir)).toBe(false)
    symlinkSync(target, join(dir, "unreached"))
    expect(unreached(dir)).toBe(true)
  } finally {
    discard(dir)
  }
})

it("removes a folder that an agent has shut, and only warns of one that stays", () => {
  const folder = mkdtempSync(join(tmpdir(), "shut-"))
  const shut = join(folder, "shut")
  mkdirSync(shut)
  writeFileSync(join(shut, "file"), "")
  chmodSync(shut, 0)
  discard(folder)
  expect(existsSync(folder)).toBe(false)

  const warn = vi.spyOn(console, "warn").mockReturnValue()
  // No user may remove it.
  discard("/proc/self/fd")
  expect(warn).toHaveBeenCalledWith("Not removed: /proc/self/fd")
})

it("sweeps only marked, abandoned trials in a private directory", () => {
  const parent = mkdtempSync(join(tmpdir(), "shared-"))
  try {
    const live = trialFolder(parent)
    const home = dirname(live)
    const name = "w-99999999-abcdef"
    const stale = join(home, name)
    const other = join(home, name.replace("abc", "def"))
    mkdirSync(join(parent, name))
    mkdirSync(other)
    mkdirSync(stale)
    writeFileSync(join(stale, ".owner"), name)
    trialFolder(parent)
    expect(existsSync(stale)).toBe(false)
    for (const keep of [join(parent, name), live, other])
      expect(existsSync(keep)).toBe(true)
    chmodSync(home, 0o755)
    expect(() => trialFolder(parent)).toThrow("Unsafe trial directory")
  } finally {
    discard(parent)
  }
})
