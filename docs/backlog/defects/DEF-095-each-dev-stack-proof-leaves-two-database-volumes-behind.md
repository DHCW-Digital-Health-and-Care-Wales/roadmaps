# DEF-095: Each dev stack proof leaves two database volumes behind

- **Status**: Needs triage — found by CHO-153 delivery
- **Severity**: Low — a developer's disk fills by two small volumes a run
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

The local gate proves hosted `dev`'s container stacks when a change touches sign-in, a
migration or the containers. Each proof starts two PostgreSQL containers and removes
them, but leaves their data volumes on the machine. Nothing else removes them, because
they have no name that ties them to a worktree. CI's machines are thrown away, so only
developers' machines are affected. `docker volume rm` clears them by hand.

## Reproduce

At commit `386ae6e1` on the default branch:

1. Run `docker volume ls --quiet | wc -l`.
2. Build both images, then run
   `scripts/container/verify-dev-stack.sh <production image> <dev tools image>`.
3. Run `docker volume ls --quiet | wc -l` again.

**Expected**: the count is unchanged.
**Actual**: it has grown by two. Seven runs left 14 anonymous volumes, created in pairs
as each run started its two databases.

## Cause

_Verified._ `cleanup` in `scripts/container/verify-dev-stack.sh` removes each container
with `docker rm --force`, which keeps the anonymous volume that the PostgreSQL image
declares. `docker rm --force --volumes` removes both.

- `rg -n 'docker rm' scripts apps/api/scripts` finds the other removals. None of them
  removes a container that declares a volume: `verify-image.sh` and `api.sh` remove the
  application's and the mock provider's, and `worktree.sh` removes its database through
  Compose.

## Acceptance criteria

### S1: The proof leaves no volume

**Given** a machine with Docker
**When** `scripts/container/verify-dev-stack.sh` passes, fails or is interrupted
**Then** the machine has no more volumes than before

## Decisions

_None yet._
