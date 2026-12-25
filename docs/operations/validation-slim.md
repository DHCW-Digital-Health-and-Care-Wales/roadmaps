# Validate a change

Show me that the change meets its requirements and preserves the behaviour people
already rely on. Choose evidence that would expose a mistake. For a bug fix, show
that you can reproduce the failure before proving the fix.

Use the project's testing standards and the affected apps' guides to decide what
needs a lasting test and what you can demonstrate directly. Run the relevant checks
as you work and use `pnpm verify:gate` against the current base before submitting
the change. Understand what the gate leaves unverified and decide what further
evidence the change warrants. Refresh the evidence after fixes.

Keep your turn open until each local check you started has finished and you have read
its result: ending the turn can kill it. Leave the files it reads unchanged meanwhile.
To undo a break that proves a test, restore a saved copy, since `git checkout` also
drops uncommitted work.

Investigate failures and explain what they mean for this change. Report what passed,
what failed and what still needs verification, including anything left to CI. Make
clear which revision the results cover.
