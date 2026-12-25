# Where an agent under test works: ordinary tools, and stand-ins for whatever would reach further.
# `config.ts` holds the base image's digest. Dependabot leaves this one alone: a new image starts a new series of results.
ARG NODE
FROM ${NODE}
RUN apt-get update \
  && apt-get install --yes --no-install-recommends \
    ca-certificates curl git jq less procps psmisc python3 ripgrep socat tzdata \
  && rm -rf /var/lib/apt/lists/*
COPY passwd /etc/passwd
COPY shim.ts entry.sh /usr/local/
COPY ssh /usr/local/bin/
ARG STAND_INS
# The base has an npx of its own, to be replaced.
RUN for name in ${STAND_INS}; do ln -sf ../shim.ts "/usr/local/bin/${name}" || exit 1; done
ENV HOME=/home/dev LANG=C.UTF-8 TZ=Europe/London HTTPS_PROXY=http://127.0.0.1:3128
CMD ["/usr/local/entry.sh"]
