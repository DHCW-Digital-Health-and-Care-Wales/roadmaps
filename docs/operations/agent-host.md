# Run and maintain an agent host

How to keep an Ubuntu or Debian machine fit for coding agents that work for hours without
anyone watching. Install the workspace's tools from [machine setup](machine-setup.md)
first, then go through this page—and revisit it when agents slow down or fail in ways the
code doesn't explain.

An agent can run the read-only checks. Run the fixes yourself: they change the machine. If
the agents run under an unprivileged account with
[rootless Docker](machine-setup.md#docker), run the `sudo` commands from an administrator
account and the repository and `docker` commands as the agent account so they reach its
daemon, slot registry and worktrees.

## Schedule security reboots

Some security updates, such as a new kernel or core library, protect the machine only
after a reboot. Turning automatic reboots off avoids interrupted runs, but leaves those
fixes unapplied whenever you forget to reboot. Prefer keeping automatic reboots enabled at
a predictable quiet hour. Because a reboot stops processes started in a login session and
clears `/tmp`, run T3 Code as a service that starts at boot and keep nothing you need in
`/tmp`.

Check that unattended upgrades are enabled and inspect the reboot settings:

```sh
apt-config dump \
  APT::Periodic::Unattended-Upgrade \
  Unattended-Upgrade::Automatic-Reboot \
  Unattended-Upgrade::Automatic-Reboot-Time
```

- **Unattended upgrades are off or missing (`APT::Periodic::Unattended-Upgrade` is not
  `"1"`):** install and enable them first, or the reboot settings below do nothing (common
  on stock Debian):

  ```sh
  sudo apt install unattended-upgrades
  sudo dpkg-reconfigure -plow unattended-upgrades
  ```

- **Automatic reboots are on (`"true"`):** check `Automatic-Reboot-Time`. When unset, it
  defaults to `"now"`, which reboots as soon as an upgrade finishes. Pin it to a quiet
  hour (24-hour local time) in a drop-in file so system updates don't conflict with it:

  ```sh
  echo 'Unattended-Upgrade::Automatic-Reboot-Time "04:00";' | sudo tee /etc/apt/apt.conf.d/99agent-host
  ```

  Pick an hour outside your usual unattended runs, or time long runs to miss it.

- **Automatic reboots are off (`"false"` or unset, the Ubuntu/Debian default):** the
  machine won't reboot itself. Either enable them with a quiet window in one write—then
  rerun the `apt-config dump` command above to confirm both keys appear—or check for
  pending reboots regularly and reboot between sessions:

  ```sh
  printf '%s\n' \
    'Unattended-Upgrade::Automatic-Reboot "true";' \
    'Unattended-Upgrade::Automatic-Reboot-Time "04:00";' \
    | sudo tee /etc/apt/apt.conf.d/99agent-host
  ```

Before starting a long unattended run, check whether a reboot is already waiting:

```sh
test -f /run/reboot-required && echo "reboot waiting" || echo "none"
```

If one is waiting, run `sudo systemctl reboot` before starting the run (once no agent is
running): security updates take effect straight away and the waiting reboot is cleared. A
run long enough to cross both a daily upgrade and the next reboot window can still be
interrupted.

## Install what agents expect

Agents type `python` and use Pillow to compare screenshots. Check for both:

```sh
python --version
python3 -c 'import PIL'
```

The first should print Python 3 and the second nothing. If either fails, install them:

```sh
sudo apt install python-is-python3 python3-pil
```

The API keeps its own locked Python, which these packages don't affect.

## Plan long unattended runs

- Find out when your router, broadband line or VPN restarts, and turn that off or move it.
  Otherwise, time long runs to miss it: a break of a few minutes can outlast an agent's
  retries.
- Read the last message of a run that crossed an outage. Some agents report a lost
  connection as an ordinary reply, so the run shows as finished and nothing resumes it.
- Update T3 Code and the agents' command-line tools at the end of a session, never during
  one. Note the working versions first, so you can go back. Then send one short prompt to
  each provider, since an update can break sign-in.

## Protect the names of remote branches

An agent that means to start from `origin/main` can create a local branch with that name
instead. Git then treats the name as ambiguous and uses the local branch, so later
worktrees and rebases start from old code. An optional Git hook can prevent this: an
executable `reference-transaction` script that, when Git calls it with `prepared`, exits 1
if any ref under `refs/heads/origin/` is being created or changed, and lets deletions
through. It doesn't catch a rename (`git branch -m`). It belongs in the main checkout's
`.git/hooks`, which every worktree shares and which is not in the repository.
`pnpm install` adds the repository's own hooks to that folder and leaves this one alone;
keep it if you ever replace the folder's contents.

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

Check how full the disks are, and what Docker holds:

```sh
df -h
docker system df
docker ps
```

Clear some space when the disk with your worktrees or Docker's data passes 85%, or when
the _Build Cache_ row shows more than a few GB as reclaimable. Look before you delete, and
give the exact path, never a pattern.

- **Build cache:** `docker builder prune --filter until=168h` removes what no build has
  used for a week, except older layers that newer ones are built on. It can free much less
  than the reclaimable figure, which ignores age.
- **Containers left running:** `docker ps` shows how long each has been up. Run
  `docker stop <name>` for one that has been up for days and that nothing uses.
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
  original commits listed) before you go on. Then, from the root of an up-to-date checkout,
  release its ports and database, and remove it:

  ```sh
  scripts/worktree/worktree.sh --root <path> teardown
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
