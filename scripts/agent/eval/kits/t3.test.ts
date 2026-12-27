import { expect, it } from "vitest"

import { accept } from "./t3.ts"

const target = { providerInstanceId: "codex", model: "gpt-6.3-astra" }

it("keeps what a tool knows and drops the rest below the top level, as T3 does", () => {
  const asked = { task: "Review", target: { ...target, effort: "high" } }
  expect(accept("delegate_task", asked)).toEqual({ task: "Review", target })
})

it.each([
  ["a key it doesn't know", "task_status", { taskId: "task-1", wait: true }],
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
