# The `dev` tools image (STY-124 D1, ADR-018 _EPC-023 amendments_): the mock sign-in
# provider, the seeder, the bootstrap tool and hosted `dev`'s ingress, for the `dev`
# environment alone and never promoted; locally and in CI, the full-stack suite against
# the production image takes its mock from it too (scripts/api.sh e2e-image, CHO-097,
# ADR-018 _CHO-097 amendments_). Each hosted `dev` service runs two containers
# from it beside the root Dockerfile's unchanged production image and a PostgreSQL
# sidecar, each reaching the others on one instance's loopback:
#   dev-oidc  python -m tools.dev_start    bootstraps, migrates and seeds the sidecar,
#                                          then becomes the mock, reached at
#                                          127.0.0.1:8001 (the default command)
#   dev-seed  python -m tools.dev_start    the public read's service's in its place
#             --seed-only                  (STY-163): the same, then serves /health
#                                          alone on 8001 (tools.dev_health)
#   ingress   python -m tools.dev_ingress  takes Cloud Run's requests on PORT (8080)
# scripts/container/verify-dev-stack.sh runs them so, with Docker alone.
#
# It holds the API's runtime dependencies, its `dev-tools` dependency group (faker,
# httpx2) and the tools those containers run, never the rest of its dev group or of
# `apps/api/tools/` (dev-tools.Dockerfile.dockerignore), and runs as an unprivileged user.
#
# Every base image is pinned by digest, to the root Dockerfile's own digests, which
# Dependabot refreshes after a week's cooldown in separate pull requests for the two
# files (.github/dependabot.yml); bump them together. Build from apps/api:
#   docker build --file apps/api/dev-tools.Dockerfile --tag roadmaps-dev-tools apps/api

FROM ghcr.io/astral-sh/uv:0.13.13@sha256:b22461f453ec935bce4a4c3f81f6a0b108868936a28d19ba268187a561bb27af AS uv

FROM python:3.15-slim@sha256:08a4c22c92b79ec821a7ad49768480039ee5b7accac3955228e75366e30abc8e AS build
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_PYTHON_DOWNLOADS=never \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/roadmaps/venv
WORKDIR /build
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --locked --no-dev --group dev-tools --no-editable --compile-bytecode \
      --no-install-project
COPY src src
RUN uv sync --locked --offline --no-dev --group dev-tools --no-editable --compile-bytecode \
    && rm -f /opt/roadmaps/venv/.lock

FROM python:3.15-slim@sha256:08a4c22c92b79ec821a7ad49768480039ee5b7accac3955228e75366e30abc8e
ENV PATH=/opt/roadmaps/venv/bin:$PATH \
    PYTHONPATH=/srv/roadmaps-dev \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
RUN rm -rf /usr/local/bin/pip* /usr/local/lib/python3.15/site-packages/pip* \
       /usr/local/lib/python3.15/ensurepip \
    && groupadd --system --gid 10001 roadmaps \
    && useradd --system --uid 10001 --gid roadmaps --no-create-home \
       --home-dir /nonexistent --shell /usr/sbin/nologin roadmaps
COPY --from=build /opt/roadmaps/venv /opt/roadmaps/venv
COPY tools /srv/roadmaps-dev/tools
USER 10001:10001
WORKDIR /srv/roadmaps-dev
EXPOSE 8080
CMD ["python", "-m", "tools.dev_start"]
