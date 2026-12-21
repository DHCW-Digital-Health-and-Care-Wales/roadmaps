# Testing standards (slim)

For each test, name a plausible mistake in our code that it would catch. What
confidence would we lose by deleting it? Weigh that against the cost of running
and maintaining it.

Cover each rule at the lowest layer that can expose the failure. Keep enough
coverage above it to prove the parts work together. Group data variants that
exercise the same branch. Use the app's guide to choose the right seam. Reserve
browser tests for behaviour only a browser can reveal and wait for observable
changes instead of sleeping.

Test outcomes and contracts callers rely on, not private helpers or internal
shapes. A check that only repeats the implementation, confirms a mock's setup
or exercises a library's own behaviour earns little. Check fakes through real
callers or a shared contract. Preserve runtime evidence required by an ADR.

Judge rare failures by their consequences. For security, isolation, data loss
and custom checks, look for proof the test fails when the safeguard breaks.
Prefer evidence from running tools over tests that imitate them. Add tooling
tests only where a custom check can fail silently or a silent failure threatens
security, isolation, data integrity or deployment.
