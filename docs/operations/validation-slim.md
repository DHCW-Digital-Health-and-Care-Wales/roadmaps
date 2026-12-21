# Validate a change

Show me that the change meets its requirements and preserves the behaviour people
already rely on. Choose evidence that would expose a mistake. For a bug fix, show
that you can reproduce the failure before proving the fix.

Use the project's testing standards and the affected apps' guides to decide what
needs a lasting test and what you can demonstrate directly. Run the relevant checks
as you work and use `pnpm verify:gate` against the current base before submitting
the change. Also run any locally runnable CI job `pnpm verify:gate` omits when your
paths trigger it (`.github/workflows/ci.yml`), such as `site-api`
(`scripts/ci/deploy-install-check.sh` on a committed head, the API build, E2E and
Lighthouse checks in `apps/public-site/README.md`, and the workflow's client-bundle
check). Refresh the evidence after fixes.

Investigate failures and explain what they mean for this change. Report what passed,
what failed and what still needs verification, including anything left to CI. Make
clear which revision the results cover.
