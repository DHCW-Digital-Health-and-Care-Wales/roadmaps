# Set up a development machine

What a workstation, or a host that runs agents, needs before
[Getting started](../../README.md#getting-started).

| Tool                  | Version                                         | Needed for                            |
| --------------------- | ----------------------------------------------- | ------------------------------------- |
| Node.js               | [`.nvmrc`](../../.nvmrc)                        | Everything                            |
| [pnpm](#pnpm)         | `packageManager` in `package.json`              | Everything                            |
| [uv](#uv)             | `required-version` in `apps/api/pyproject.toml` | The API, and `pnpm typecheck`         |
| [Docker](#docker)     | Engine 28.3.3 or later, with Compose and Buildx | The API's database, its tests, images |
| [Chromium](#chromium) | The one Playwright installs                     | Browser tests                         |

Test suites use every core. On a small machine (4 threads), run one at a time.

## pnpm

Node.js 26 has no Corepack, so run `npm install --global pnpm`. If npm's global folder
isn't on your `PATH`, add `--prefix ~/.local` (with `~/.local/bin` on it).

## uv

[Install uv](https://docs.astral.sh/uv/getting-started/installation/). If the project
refuses its version, run `uv self update <version>` with one in range.

## Docker

On macOS, use Docker Desktop. On Linux, install
[Docker Engine](https://docs.docker.com/engine/install/).

Membership of the `docker` group is equivalent to root. For an account that shouldn't
have root, such as one that runs agents, use
[rootless Docker](https://docs.docker.com/engine/security/rootless/) instead. On Ubuntu,
add Docker's apt repository, then as root:

```sh
systemctl mask docker.service docker.socket   # only the rootless daemon should run
apt-get install docker-ce docker-ce-cli containerd.io docker-buildx-plugin \
  docker-compose-plugin docker-ce-rootless-extras uidmap slirp4netns
systemctl disable --now containerd.service
loginctl enable-linger <account>              # start at boot, without a login
```

As the account, in its own login session (SSH, not `su`):

```sh
dockerd-rootless-setuptool.sh install
systemctl --user enable --now docker
docker info   # lists "rootless" under Security Options
```

## Chromium

After `pnpm install`, run
`apps/editor/node_modules/.bin/playwright install --with-deps chromium`. On Linux its
system packages need root. Without it, list them for an administrator with
`playwright install-deps --dry-run chromium`, then run `playwright install chromium`.
