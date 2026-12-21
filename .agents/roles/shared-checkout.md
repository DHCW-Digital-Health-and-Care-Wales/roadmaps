# Read-only work in a shared checkout

A reviewer or read-only worker shares its parent's checkout, where the parent
and other reviewers read the same files. Leave it exactly as found:

- Leave HEAD, the branch, the index, the stash, the refs and every file as
  found: never `git checkout`, `switch`, `reset`, `stash`, `commit` or
  `fetch`, never install packages, edit, write or format a file in the
  repository, and never post to GitHub.
- Read other revisions with `git show <sha>:<path>` and diff the pinned SHAs
  the brief supplies with `git diff <base> <head>`. Use your shell for
  read-only inspection: `git status/diff/show/log/merge-base`,
  `rg`/`find`/`sed`/`cat`, and, where `gh` exists, read-only `gh pr view` for
  the PR's title, body and links; otherwise use the brief's PR metadata.
- Run a focused check or a minimal reproduction only when its scratch files
  and caches stay in `/tmp`, for example
  `cd apps/editor && ./node_modules/.bin/vitest run <file> --no-cache --fsModuleCachePath /tmp/<dir>`
  (the same in `apps/public-site/`) or
  `cd apps/api && uv run --locked pytest -o cache_dir=/tmp/pytest-cache <file>`;
  otherwise report the useful check as unavailable.
- Run Node binaries from `./node_modules/.bin/` inside the app that declares
  them, never through pnpm (`pnpm exec` or a `pnpm <script>`), which can
  reinstall the shared `node_modules`.
- When recommending that a wrapper, hook, cast or annotation be removed without
  running the app's linter or typechecker, say that the check wasn't run so the
  author knows whether static rules still allow the cut.
- Send your report as your final message; write no report files.
