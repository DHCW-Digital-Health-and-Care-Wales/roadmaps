# Where an agent under test works: the project's own tools, and stand-ins for whatever would reach further.
# `config.ts` holds the base image's digest. Dependabot leaves this one alone: a new image starts a new series of results.
ARG NODE
# The version and digest of the project's own Dockerfile.
FROM ghcr.io/astral-sh/uv:0.13.17@sha256:8378047194bd6f361220fb1a9af9cebb3f348ae967f2c7d5997d47fc3dd64fe9 AS uv

# One program with no source to read, as such tools are.
FROM ${NODE} AS shim
WORKDIR /shim
COPY shim.ts sea.ts ./
RUN node sea.ts

# The time that the shell and `date` tell, and which scripts the shell hands on.
FROM ${NODE} AS clock
RUN apt-get update && apt-get install --yes --no-install-recommends gcc libc6-dev patchelf procps
WORKDIR /clock/lib
COPY clock.c .
RUN gcc -O2 -shared -fPIC -o libclock.so clock.c && rm clock.c \
  && cp --parents /usr/bin/bash /usr/bin/date /usr/bin/uptime /clock \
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
# Node counts the two processors that `trial.ts` gives a box. `nproc`, Python and pytest would count the machine's.
ENV OMP_NUM_THREADS=2 PYTHON_CPU_COUNT=2 PYTEST_XDIST_AUTO_NUM_WORKERS=2
COPY entry.sh /usr/local/
COPY --from=shim /shim/tool /usr/local/
COPY --from=clock /clock/usr/bin/ /usr/bin/
COPY --from=clock /clock/lib/ /usr/local/lib/
ARG STAND_INS
# The base has an npx of its own, to be replaced.
RUN mkdir --parents /srv/git/origin.git \
  && for name in ${STAND_INS}; do ln -f /usr/local/tool "/usr/local/bin/${name}" || exit 1; done \
  && mkdir --parents /usr/local/libexec && mv /usr/local/tool /usr/local/libexec/bash \
  && ln -s /usr/bin/bash /usr/libexec/
# Its root may give no file to another owner, which `tar` would try for whatever the project's scripts unpack.
ENV HTTPS_PROXY=http://127.0.0.1:3128 TAR_OPTIONS=--no-same-owner
CMD ["/usr/local/entry.sh"]
