# Validate a change

Show me that the change meets its requirements and preserves the behaviour people
already rely on. Choose evidence that would expose a mistake. For a bug fix, show
that you can reproduce the failure before proving the fix.

Use the project's testing standards and the affected apps' guides to decide what
needs a lasting test and what you can demonstrate directly. Run the relevant checks
as you work, including each Playwright spec you add or change. Before submitting the
change, run `pnpm verify:gate --skip-e2e` against the current base. It leaves the
browser suites to CI, but keeps full-stack for a change to sign-in, a migration or the
containers. Understand what the gate leaves unverified and decide what further
evidence the change warrants. Refresh the evidence after fixes.

Keep your turn open until you've read the result of every local check you started:
ending it can kill them. Leave the files they read unchanged meanwhile. Undo a
test-proving break from a saved copy: `git checkout` also drops uncommitted work.

Investigate failures and explain what they mean for this change. Report what passed,
what failed and what still needs verification, including anything left to CI. Make
clear which revision the results cover.
