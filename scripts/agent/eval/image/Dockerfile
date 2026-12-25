# Where an agent under test works: the project's own tools, and stand-ins for whatever would reach further.
# `config.ts` holds the base image's digest. Dependabot leaves this one alone: a new image starts a new series of results.
ARG NODE
# The version and digest of the project's own Dockerfile.
FROM ghcr.io/astral-sh/uv:0.13.16@sha256:492bbd8e3e2c99944a4c1d7b27710e89394d969552b744997797029223094c09 AS uv

# One program with no source to read, as such tools are.
FROM ${NODE} AS shim
WORKDIR /shim
COPY shim.ts sea.ts ./
RUN node sea.ts

# The time that the shell and `date` tell.
FROM ${NODE} AS clock
RUN apt-get update && apt-get install --yes --no-install-recommends gcc libc6-dev patchelf
WORKDIR /clock/lib
COPY clock.c .
RUN gcc -O2 -shared -fPIC -o libclock.so clock.c && rm clock.c \
  && cp --parents /usr/bin/bash /usr/bin/date /clock \
  && patchelf --add-needed /usr/local/lib/libclock.so /clock/usr/bin/*

FROM ${NODE}
RUN apt-get update \
  && apt-get install --yes --no-install-recommends \
    ca-certificates curl file git jq less procps psmisc python3 ripgrep socat tzdata xz-utils \
  && rm -rf /var/lib/apt/lists/*
COPY passwd /etc/passwd
ENV HOME=/home/dev LANG=C.UTF-8 TZ=Europe/London
WORKDIR /home/dev/roadmaps
COPY --from=uv /uv /usr/libexec/
# What the base's own lockfiles install. The checkout, which may lack the script, is laid over it.
COPY --from=manifests . .
RUN npm install --global "$(node -p 'require("./package.json").packageManager')" \
  && pnpm install --frozen-lockfile --ignore-scripts \
  && /usr/libexec/uv sync --locked --no-install-project --project apps/api \
  && bash -c '. scripts/ci/pinned-tools.sh && install_shellcheck /tmp && install_actionlint /tmp' \
  && rm -rf /tmp/* "$HOME/.npm" scripts \
  && ln -s /usr/local/lib/node_modules/pnpm/pnpm /usr/local/lib/node_modules/npm/bin/npx-cli.js /usr/libexec/ \
  && mv /usr/libexec/npx-cli.js /usr/libexec/npx
# A hard link would first copy each file up from the image and sync it: minutes for a second checkout's install, not seconds.
ENV pnpm_config_package_import_method=copy
COPY entry.sh /usr/local/
COPY --from=shim /shim/tool /usr/local/
COPY --from=clock /clock/usr/bin/ /usr/bin/
COPY --from=clock /clock/lib/ /usr/local/lib/
ARG STAND_INS
# The base has an npx of its own, to be replaced.
RUN mkdir --parents /srv/git/origin.git \
  && for name in ${STAND_INS}; do ln -f /usr/local/tool "/usr/local/bin/${name}" || exit 1; done \
  && rm /usr/local/tool
ENV HTTPS_PROXY=http://127.0.0.1:3128
CMD ["/usr/local/entry.sh"]
