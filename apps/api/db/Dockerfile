# The API's local and CI database (apps/api/compose.yaml): PostgreSQL 18 with the
# plpgsql_check extension, which tests/integration/test_plpgsql_check.py creates inside a
# transaction it rolls back, so no migration, template or hosted database holds it
# (CHO-064, ADR-015 Engine). Hosted databases run the managed engine, never this image.

# Pinned by digest, which Dependabot refreshes (.github/dependabot.yml). Find the
# digest with: docker buildx imagetools inspect postgres:18
FROM postgres:18@sha256:f5cbc081c25690710f3fc6f4c61a7565382bae01ca0d0f2028a53d7926b85a20

# Pinned exactly, from PGDG, the base image's own source; trixie-pgdg-archive keeps it
# installable once trixie-pgdg drops it. Dependabot cannot bump it: list the versions with
#   docker run --rm --entrypoint bash postgres:18 -c
#     'apt-get update -qq && apt-cache madison postgresql-18-plpgsql-check'
# take the latest that PGDG published at least a week ago, as Dependabot's cooldown waits
# (its date is in https://apt.postgresql.org/pub/repos/apt/pool/main/p/plpgsql-check/),
# and bump it in its own pull request, whose CI runs every routine through it.
ARG PLPGSQL_CHECK_VERSION=2.11.1-1.pgdg13+1

# apt-archive.postgresql.org serves HTTPS alone, so the CA bundle comes first. Both PGDG
# suites are signed by the key the base image already trusts, and any fetch or signature
# failure fails the build. PostgreSQL is held at the base image's version, so the
# extension never upgrades it past the pinned digest, and the build fails unless both
# packages are at the versions pinned here.
RUN set -eux; \
	apt-get update --error-on=any; \
	apt-get install --yes --no-install-recommends ca-certificates; \
	echo "deb [ signed-by=/usr/local/share/keyrings/postgres.gpg.asc ] https://apt-archive.postgresql.org/pub/repos/apt trixie-pgdg-archive main" \
		> /etc/apt/sources.list.d/pgdg-archive.list; \
	apt-get update --error-on=any; \
	apt-mark hold "postgresql-$PG_MAJOR"; \
	apt-get install --yes --no-install-recommends \
		"postgresql-$PG_MAJOR-plpgsql-check=$PLPGSQL_CHECK_VERSION"; \
	test "$(dpkg-query --showformat='${Version}' --show "postgresql-$PG_MAJOR")" = "$PG_VERSION"; \
	test "$(dpkg-query --showformat='${Version}' --show "postgresql-$PG_MAJOR-plpgsql-check")" \
		= "$PLPGSQL_CHECK_VERSION"; \
	rm -rf /var/lib/apt/lists/*
