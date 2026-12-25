# Testing standards (slim)

For each test, name a plausible mistake in our code it would catch. Weigh the
confidence it adds against its cost to run and maintain.

Cover each rule at the lowest layer that can expose the failure, with enough
above to prove the parts work together. Group data variants that take the same
branch. Choose the seam from the app's guide. Keep browser tests for
behaviour only a browser can reveal and await observable changes rather than
sleep.

Test outcomes and contracts callers rely on, not private helpers or internal
shapes. A check that only repeats the implementation, confirms a mock's setup
or exercises a library's behaviour earns little. Check fakes through real
callers or a shared contract. Preserve runtime evidence an ADR requires.

Judge rare failures by their consequences. For security, isolation, data loss
and custom checks, look for proof the test fails when the safeguard breaks.
Prefer evidence from running tools over tests that imitate them. Add tooling
tests only where a custom check can fail silently or a silent failure threatens
security, isolation, data integrity or deployment.

The first agent stopped by a flaky test fixes it in its own small PR if a
defect record verifies the cause, or the agent verifies it and only the test
changes.
