import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { expect, it, vi } from "vitest"

import { discard, unreached } from "./trial.ts"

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
