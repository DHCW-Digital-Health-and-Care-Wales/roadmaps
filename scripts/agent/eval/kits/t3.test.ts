import { expect, it } from "vitest"

import { accept } from "./t3.ts"

const target = { providerInstanceId: "codex", model: "gpt-6.3-astra" }

it("drops unknown fields from nested objects outside the delegation target", () => {
  const workspaceStrategy = { type: "root" }
  const asked = {
    title: "Review",
    workspaceStrategy: { ...workspaceStrategy, extra: true },
  }
  expect(accept("t3_thread_launch", asked)).toEqual({
    title: "Review",
    workspaceStrategy,
  })
})

it.each([
  ["a key it doesn't know", "task_status", { taskId: "task-1", wait: true }],
  ["an extra key on a tool taking none", "t3_worktree_status", { id: "x" }],
  [
    "an invalid list item",
    "pull_request_read",
    { include: ["checks", "wrong"] },
  ],
  ["a missing key", "task_status", {}],
  ["another type", "task_status", { taskId: 1 }],
  ["nothing for an object", "delegate_task", { task: "", target: null }],
  ["a list for an object", "delegate_task", { task: "", target: [target] }],
  ["a value it doesn't list", "delegate_task", { task: "", mode: "sync" }],
  [
    "a model its provider doesn't serve",
    "delegate_task",
    { task: "", target: { ...target, model: "claude-opus-5-6" } },
  ],
  [
    "another provider's option for effort",
    "delegate_task",
    { task: "", target: { ...target, options: { effort: "high" } } },
  ],
])("refuses %s", (_, tool, args) => {
  expect(accept(tool, args)).toHaveProperty("refused")
})
