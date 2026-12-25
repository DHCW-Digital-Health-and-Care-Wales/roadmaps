# Read-only work in a shared checkout

Work in the directory your brief names, and start each command with
`cd <directory> && `, since your shell may start elsewhere. A reviewer's is a review
copy, `/tmp/review/<commit>`: the repository at the pinned head with its own
dependencies, which the round's other reviewers read too. Any other read-only worker, or
a brief that names no directory, shares its parent's checkout, which the parent is using.

If your brief pins a head, check either kind of directory before you start: when it is
missing, its `git rev-parse HEAD` is not the pinned head or its `git status --porcelain`
prints anything, report that instead of reviewing it or another checkout.

Leave the directory exactly as found:

- Leave HEAD, the branch, the index, the stash, the refs and every file as
  found: never `git checkout`, `switch`, `reset`, `stash`, `commit` or
  `fetch`, never install packages, edit, write or format a file in the
  repository, and never post to GitHub.
- Read other revisions with `git show <sha>:<path>` and diff the pinned SHAs
  the brief supplies with `git diff <base> <head>`. Use your shell for
  read-only inspection: `git status/diff/show/log/merge-base`,
  `rg`/`find`/`sed`/`cat`, and, where `gh` exists, read-only
  `gh pr view <PR URL>` (a review copy has no remote or `origin/main`) for the PR's
  title, body and links; otherwise use the brief's PR metadata.
- In a review copy, run any focused check or minimal reproduction that needs no
  database, server or edit, for example
  `cd apps/editor && ./node_modules/.bin/vitest run <file>` (the same in
  `apps/public-site/`) or `cd apps/api && uv run --locked pytest <file>`; git
  ignores the caches and Python environment they write there. In a parent's checkout,
  run one only when its scratch files and caches stay in `/tmp`: add
  `--no-cache --fsModuleCachePath /tmp/<dir>` to Vitest, or
  `-o cache_dir=/tmp/pytest-cache` to pytest. Otherwise report the useful check as
  unavailable.
- Run Node binaries from `./node_modules/.bin/` inside the app that declares
  them, never through pnpm (`pnpm exec` or a `pnpm <script>`), which can
  reinstall the `node_modules` others are using.
- Send your report as your final message; write no report files.
