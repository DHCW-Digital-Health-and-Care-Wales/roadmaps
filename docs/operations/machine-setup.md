# Set up a development machine

What a workstation, or a host that runs agents, needs. Clone the repository first, then
return to [Getting started](../../README.md#getting-started). For keeping an Ubuntu or
Debian host fit for long unattended agent runs, see [agent host upkeep](agent-host.md).

| Tool                        | Version                                         | Needed for                                |
| --------------------------- | ----------------------------------------------- | ----------------------------------------- |
| [Node.js](#nodejs-and-pnpm) | [`.nvmrc`](../../.nvmrc) or later               | Everything                                |
| [pnpm](#nodejs-and-pnpm)    | `packageManager` in `package.json`              | Everything                                |
| [uv](#uv)                   | `required-version` in `apps/api/pyproject.toml` | The API, `pnpm typecheck` and `pnpm lint` |
| [Docker](#docker)           | Engine 28.3.3 or later, with Compose and Buildx | The API's database, its tests, images     |
| [Chromium](#chromium)       | The one Playwright installs                     | Browser tests                             |
| `fuser`                     | Any (Ubuntu's `psmisc`)                         | `pnpm verify:gate` (Linux x86-64 only)    |
| `jq`                        | Any                                             | `pnpm repo:test` and `pnpm verify:gate`   |

On a small machine (4 threads, 8 GB), run one test suite at a time, and give ESLint more
memory with `export NODE_OPTIONS=--max-old-space-size=4096`. If `/tmp` is held in memory,
set `TMPDIR=/var/tmp` for `pnpm verify:gate`, whose image scan needs over 2 GB there.

## Node.js and pnpm

[Install Node.js](https://nodejs.org/en/download): a Linux distribution's own package is
often too old. Node.js 26 no longer includes Corepack, so install pnpm from the
repository root with:

```sh
npm install --global "$(node -p 'require("./package.json").packageManager')"
```

If npm's global folder isn't on your `PATH`, add `--prefix ~/.local`, with
`~/.local/bin` on it.

## uv

[Install uv](https://docs.astral.sh/uv/getting-started/installation/). If the project
refuses its version, install one in range.

## Docker

On macOS, use Docker Desktop. On Linux, install
[Docker Engine](https://docs.docker.com/engine/install/).

Membership of the `docker` group is equivalent to root. For an account that shouldn't
have root, such as one that runs agents, use
[rootless Docker](https://docs.docker.com/engine/security/rootless/) instead, and keep
the account out of the `docker` and `sudo` groups. On Ubuntu, add Docker's apt
repository, then as root:

```sh
systemctl mask --now docker.service docker.socket   # only the rootless daemon should run
rm -f /var/run/docker.sock
apt-get install docker-ce docker-ce-cli containerd.io docker-buildx-plugin \
  docker-compose-plugin docker-ce-rootless-extras uidmap slirp4netns
systemctl disable --now containerd.service
loginctl enable-linger <account>   # start at boot, without a login
```

As the account, in its own login session (SSH, not `su`):

```sh
dockerd-rootless-setuptool.sh install
docker info                 # lists "rootless" under Security Options
ls /var/run/docker.sock     # no such file: no root daemon to reach
```

## Chromium

After `pnpm install`, from the repository root:

```sh
apps/editor/node_modules/.bin/playwright install --with-deps chromium
```

On Linux its system packages need root. Without it, have an administrator install those
that `apps/editor/node_modules/.bin/playwright install-deps --dry-run chromium` lists,
then run the command above without `--with-deps`.
