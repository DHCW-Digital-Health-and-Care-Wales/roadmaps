import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { expect, it, vi } from "vitest"

import { discard } from "./trial.ts"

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
