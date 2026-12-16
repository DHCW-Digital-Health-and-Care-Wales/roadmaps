import { defineConfig } from "vitest/config"

// Repository checks, worktree scripts and shared design tokens. Each app runs its own tests.
export default defineConfig({
  test: {
    include: [
      "build/**/*.test.ts",
      "scripts/**/*.test.ts",
      "packages/design-tokens/**/*.test.ts",
    ],
  },
})
