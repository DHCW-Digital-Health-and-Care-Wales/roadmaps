# shellcheck shell=bash
# Sourced by the container proofs (verify-image.sh, verify-dev-stack.sh): reads hosted
# `dev`'s containers from infra/envs/dev/containers/<service>.json, the files deploy-dev
# deploys each service from, so each proof runs what `dev` runs (DEF-048, STY-159). It
# reads with an image's own Python, since the hosts that run the proofs promise only
# Docker.

dev_containers="$(dirname "${BASH_SOURCE[0]}")/../../infra/envs/dev/containers"

# Prints one value per line from service $2's containers file, read as `c` by the Python
# expression $3, which yields a list of strings, run in image $1.
read_dev_containers() {
  docker run --rm --interactive "$1" python -c "
import json, sys
c = json.load(sys.stdin)
print('\n'.join($3))
" < "$dev_containers/$2.json"
}

# Prints the command and arguments service $2 runs in its container $3, one per line,
# read in image $1.
dev_command() {
  read_dev_containers "$1" "$2" "c['deployed']['$3']['command'] + c['deployed']['$3']['args']"
}

# Prints the stock PostgreSQL image, by digest, that service $2 runs, read in image $1.
dev_postgres_image() {
  read_dev_containers "$1" "$2" '[c["postgres"]]'
}
