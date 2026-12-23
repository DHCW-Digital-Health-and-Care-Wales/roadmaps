# The production image (STY-118, ADR-020): the API, with the editor's API-mode build that
# it serves on its own origin. One immutable image serves `dev`, `pre-prod` and `prod`, a
# Cloud Run service per serving mode (`ROADMAPS_SERVE_MODE`), and the Cloud Run Jobs that
# migrate and purge (`python -m roadmaps_api.migrate`, `roadmaps-purge-*`), run a platform
# operator command (`python -I /opt/roadmaps/venv/bin/roadmaps-create-tenant`, STY-104)
# and, until cut-over, import the Google Sheet (`roadmaps-import-sheets`, STY-165), which
# override the command; no restrictive ENTRYPOINT stands in their way. A platform command
# holds PATH, LANG and the PYTHON* variables below to their values here
# (`roadmaps_api.platform.launch`), so a change to one changes both.
#
# It holds none of the API's dev dependencies and none of `apps/api/tools/` (the mock
# provider, the seeder and the local tools: STY-118 S3), and runs as an unprivileged user
# from a directory without `apps/api/`, so `import tools` finds nothing.
# `scripts/container/verify-image.sh` proves both on the built image.
#
# Every base image is pinned by digest, which Dependabot refreshes after a week's
# cooldown (.github/dependabot.yml). Find a digest with:
#   docker buildx imagetools inspect <image>:<tag>
# Build from the repository's root, whose `.dockerignore` lets in only what this reads:
#   docker build --build-arg GITHUB_SHA="$(git rev-parse HEAD)" -t roadmaps .

# Inside apps/api/pyproject.toml's `uv_build` range, so uv builds the API's package with
# its own bundled backend, never one fetched from the index outside the lock.
FROM ghcr.io/astral-sh/uv:0.13.16@sha256:492bbd8e3e2c99944a4c1d7b27710e89394d969552b744997797029223094c09 AS uv

# The editor, built for the API (`VITE_DATA_SOURCE=api`) and served from the root.
FROM node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS editor
# Node 25 and later ship no Corepack, so pnpm is installed as package.json's
# `packageManager` names it. CI=true keeps lefthook's postinstall from installing hooks.
ENV CI=true
RUN npm install --global --no-fund --no-audit pnpm@12.18.0
WORKDIR /build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/editor/package.json apps/editor/
COPY packages/api-types/package.json packages/api-types/
COPY packages/design-tokens/package.json packages/design-tokens/
RUN pnpm install --frozen-lockfile --filter "@roadmaps/editor..."
COPY tsconfig.base.json ./
COPY scripts/worktree/dev-ports.ts scripts/worktree/
COPY packages/api-types/src packages/api-types/src
COPY packages/design-tokens/tokens.css packages/design-tokens/
COPY apps/editor apps/editor
# The commit the footer names; a build without it says "dev".
ARG GITHUB_SHA
RUN VITE_DATA_SOURCE=api VITE_BASE_PATH=/ GITHUB_SHA="${GITHUB_SHA}" \
    pnpm --filter @roadmaps/editor build

# The API's runtime dependencies and its package, compiled, into a virtual environment;
# never its dev dependency group, and never its tools, which its package does not hold.
FROM python:3.15-slim@sha256:b70a7fb3e60ceaf202ec9643be7d05cfddd334840ec58c54cda64242d743e41d AS api
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_PYTHON_DOWNLOADS=never \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/roadmaps/venv
WORKDIR /build/apps/api
COPY apps/api/pyproject.toml apps/api/uv.lock apps/api/.python-version ./
RUN uv sync --locked --no-dev --no-editable --compile-bytecode --no-install-project
COPY apps/api/src src
# Offline: every dependency is installed above, and the build backend is uv's own, so a
# backend uv would have to fetch fails the build instead.
RUN uv sync --locked --offline --no-dev --no-editable --compile-bytecode \
    && rm -f /opt/roadmaps/venv/.lock

FROM python:3.15-slim@sha256:b70a7fb3e60ceaf202ec9643be7d05cfddd334840ec58c54cda64242d743e41d
ENV PATH=/opt/roadmaps/venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
# No package installer at run time: the base image's pip, and the copy ensurepip bundles,
# go (their vendored libraries are what the image scan would otherwise report).
RUN rm -rf /usr/local/bin/pip* /usr/local/lib/python3.15/site-packages/pip* \
       /usr/local/lib/python3.15/ensurepip \
    && groupadd --system --gid 10001 roadmaps \
    && useradd --system --uid 10001 --gid roadmaps --no-create-home \
       --home-dir /nonexistent --shell /usr/sbin/nologin roadmaps
# Owned by root and read-only to the user the API runs as (uv's world-writable lock
# file is left behind above); verify-image.sh checks nothing there is writable.
COPY --from=api /opt/roadmaps/venv /opt/roadmaps/venv
# The fixed path `roadmaps_api.app.EDITOR_STATIC_DIR` serves in editor mode.
COPY --from=editor /build/apps/editor/dist /srv/roadmaps/editor
USER 10001:10001
WORKDIR /srv/roadmaps
EXPOSE 8080
# Cloud Run's PORT, else 8080; a sidecar passes its own `--host` and `--port`.
CMD ["python", "-m", "roadmaps_api.server", "--host", "0.0.0.0"]
