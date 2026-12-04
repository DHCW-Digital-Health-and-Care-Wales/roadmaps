# DEF-049: An IAP accessor with a capital letter fails `policy-check`, so `deploy-dev` stays closed

- **Status**: Done
- **Severity**: Medium — `dev` never deploys while the variables file lists such an
  accessor, though it fails closed
- **Area**: Infrastructure + Docs
- **Epic**: [EPC-023-hosting-and-infrastructure-security](../../EPC-023-hosting-and-infrastructure-security/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-021 _STY-119 amendments_
- **Suggested model**: Sonnet — a one-rule change to a validation and the check that
  mirrors it
- **Delivered**: [#428](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/428)

## Summary

Found by `STY-126` Stage 1, after `DEF-048`'s fix. `dev.tfvars.json` listed an IAP
accessor with capital letters in the address, as people often write their own. The
apply granted it, but IAM stores a `user:` address in lowercase, so `policy-check` compared
the lowercase grant with the capitalised address, found no match and failed, naming the
grant as one the bootstrap does not declare. `deploy-dev` then stayed closed. Nobody
gained access they should not have; the workaround is to lowercase the address in the
file.

## Reproduce

At commit `b9c1651e` on the default branch, with `dev` bootstrapped:

1. List an accessor in `dev.tfvars.json`'s `iap_members` with a capital letter, such as
   `user:First.Last@wales.nhs.uk`.
2. Push to `main`, which runs `infra-apply`, then `policy-check`.

**Expected**: either the plan refuses the address, or `policy-check` passes.
**Actual**: `infra-apply` succeeds; `policy-check` fails with `iap_service grants
roles/iap.httpsResourceAccessor to user:first.last@…, which bootstrap does not declare`;
`deploy-dev` logs `nothing to deploy: policy-check … is FAILURE`.

## Cause

Verified live. `infra/envs/dev/variables.tf`'s `iap_members` validation and
`policy_check.py`'s `IAP_MEMBER` both accept `[A-Za-z0-9._%+-]` before the domain. The
IAP resource's IAM policy returns a `user:` member's address in lowercase, and
`check_policies` compares `(role, member)` pairs exactly, so a capitalised entry never
matches its own grant. By code trace, the bootstrap's `operator_bindings` reaches the
same comparison with no validation at all, so a capitalised operator would fail the
same way.

- `rg -n 'A-Za-z0-9\._%\+-' infra` — the two `iap_members` patterns above.
- `rg -n 'var\.(iap_members|operator_bindings|config_writers|alert_email)' infra` — of the
  members a variables file declares, `iap_members` and `operator_bindings` reach
  `check_policies`; `config_writers` and `alert_email` are never compared with an IAM
  policy, and service accounts' addresses are made in lowercase.

## Acceptance criteria

### S1: An accessor that is not in lowercase is refused before it is granted

**Given** `dev.tfvars.json` lists an IAP accessor with a capital letter
**When** `infra/envs/dev` is planned, or `policy-check` reads the file
**Then** the plan fails on `iap_members`, and `policy-check` fails naming the file's
accessor as not an individual `wales.nhs.uk` account in lowercase, never as an
undeclared grant
**And** a lowercase accessor passes both, as before.

### S2: An operator binding whose address is not in lowercase is refused before it is granted

**Given** `bootstrap.tfvars.json` lists an operator binding whose address has a capital
letter
**When** `infra/bootstrap` is planned
**Then** the plan fails on `operator_bindings`
**And** a type IAM itself spells with capitals, as `serviceAccount:`, passes.

## Decisions

- **D1** (owner, 2026-12-04, delivery chat): require lowercase, over comparing addresses
  without regard to case, so the file always says what IAM stores. The owner also chose
  to lowercase `dev`'s live file by hand, which cleared `policy-check` before this fix.
- **D2** (agent, 2026-12-04, review round 1): D1's rule covers every member a variables
  file declares that `policy-check` compares, so it extends to `operator_bindings` (S2),
  whose type prefix keeps IAM's own spelling. It refuses a member with no `type:` prefix,
  such as `allUsers`, which `policy-check` refuses anyway, and a `principal://` subject IAM
  keeps in capitals, which no operator binding takes; a later one that does amends the
  rule. `IAP_MEMBER` now matches a whole entry, as Terraform's pattern does, so a trailing
  newline no longer passes it.

## Delivery

### Departures

- **`policy-check`'s rule goes live on the next bootstrap apply**: the bootstrap inlines
  `policy_check.py` into the `policy-check` trigger, so `infra-apply` alone does not
  change it. `infra/envs/dev`'s validation goes live on the next `infra-apply`, and
  `operator_bindings`' on the next bootstrap plan.
- **An alias is not caught**: IAM replaces an alias with the account's primary address,
  so an accessor listed by a lowercase alias passes both checks, then fails
  `policy-check` as an undeclared grant, closed as before. The runbook asks for primary
  addresses.

### Contract for dependents

- A member a variables file declares for `policy-check` to compare is written as IAM
  stores it: its type as IAM spells it, then the primary address in lowercase.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `infra/envs/dev/tests/dev.tftest.hcl` (`an_account_with_a_capital_letter_is_refused`) and `infra/tests/test_policy_check.py` (`test_iap_accessors_other_than_individual_nhs_wales_accounts_in_lowercase_fail`, with a trailing newline case), each seen failing before the fix; the lowercase fixtures pass |
| S2       | `infra/bootstrap/tests/bootstrap.tftest.hcl` (`an_operator_binding_with_a_capital_letter_is_refused`, `an_operator_binding_for_a_service_account_is_accepted`)                                                                                                                                              |
