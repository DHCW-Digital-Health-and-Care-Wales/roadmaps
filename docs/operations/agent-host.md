# Set up a machine that runs agents

How to keep a machine of your own fit for coding agents that work for hours without
anyone watching. The commands are for Ubuntu or Debian. Run them yourself: they change
your machine, so an agent only reports what it finds.

## Check the machine

```sh
scripts/agent/host-check.sh
```

This lists what differs from this page, with the command that fixes each: automatic
reboots, `python` and Pillow, disk space, stale build cache and containers left running.
It changes nothing and needs no root. Run it after setting the machine up, and again when
agents slow down or fail in ways the code doesn't explain.

## Reboot when you choose

Unattended upgrades can be set to reboot the machine at a fixed time, which kills every
agent run in progress. Keep the security updates and turn off only the reboot:

```sh
echo 'Unattended-Upgrade::Automatic-Reboot "false";' | sudo tee /etc/apt/apt.conf.d/99agent-host
```

Some updates, such as a new kernel, protect you only after a reboot. When the check says
one is waiting, reboot at the end of that day's work, once no agent is running.

## Install what agents expect

```sh
sudo apt install python-is-python3 python3-pil
```

Agents type `python` and use Pillow to compare screenshots. The API keeps its own locked
Python, which these packages don't affect.

## Plan long unattended runs

- Find out when your router, broadband line or VPN restarts, and turn that off or move it.
  Otherwise, time long runs to miss it: a break of a few minutes can outlast an agent's
  retries.
- Read the last message of a run that crossed an outage. Some agents report a lost
  connection as an ordinary reply, so the run shows as finished and nothing resumes it.
- Update T3 Code and the agents' command-line tools at the end of a session, never during
  one. Note the working versions first, so you can go back. Then send one short prompt to
  each provider, since an update can break sign-in.

## Hold back self-hosted CI runners

A GitHub Actions runner on the same machine competes with the agents for the processor.
Put every runner in one slice with a low weight. It still uses idle cores, but gives way
when agents need them. A weight set on the runner's service alone does nothing when the
agents run in your login session, because systemd compares weights only within one slice.

1. Run `sudo systemctl edit --force --full ci.slice` and enter:

   ```ini
   [Slice]
   CPUWeight=20
   ```

   Everything else has a weight of 100. Add `CPUQuota=400%` to cap the runners at four
   cores even when the machine is idle.

2. List the runners with `systemctl list-units 'actions.runner.*'`. For each, run
   `sudo systemctl edit <unit>` and enter:

   ```ini
   [Service]
   Slice=ci.slice
   ```

3. When the runner has no job, run `sudo systemctl restart <unit>`. `systemctl status <unit>`
   should then show its processes under `/ci.slice`.

Containers a job starts belong to Docker, not to the runner, so limit those in the
workflow (`docker run --cpus`). `sudo systemctl revert <unit>` followed by a restart undoes
the change.

## Free disk space

Look before you delete, and give the exact path, never a pattern.

- **Build cache:** `docker builder prune --filter until=168h` removes what no build has
  used for a week, except older layers that newer ones are built on.
- **Local databases:** `pnpm worktree:reap` stops idle ones and deletes those of worktrees
  that are gone or have been idle for three days. A stopped database's volume looks unused
  to Docker, so `docker volume prune --all` would delete data a worktree still needs.
- **Worktrees:** list them with `git worktree list`. For one no agent is using, check that
  nothing is uncommitted or unpushed:

  ```sh
  git -C <path> status --short
  git -C <path> log --oneline HEAD --not --remotes
  ```

  If either prints anything, find out whether it reached `main` (a squash merge leaves the
  original commits listed) before you go on. Then release its ports and database, and
  remove it:

  ```sh
  <path>/scripts/worktree/worktree.sh teardown
  git worktree remove <path>
  ```

  Git refuses if files are uncommitted; don't add `--force`. It deletes ignored files,
  such as `.env.local`, without asking.

- **Stray folders:** a folder beside the worktrees that `git worktree list` doesn't show may
  hold work an agent saved to a mistyped path. Compare its files with `main` and keep any
  that exist nowhere else before you delete it. Short, readable worktree names prevent
  this; agents often mistype ones that look like random IDs.
- **Temporary files:** `du -xsh "${TMPDIR:-/tmp}"/* | sort -h | tail` shows the largest.
  Delete a folder only when the session that made it has ended.
