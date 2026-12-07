# shellcheck shell=bash
# Sourced by the container proofs (verify-image.sh, verify-dev-stack.sh): reads hosted
# `dev`'s containers from infra/envs/dev/containers.json, the file deploy-dev deploys
# from, so each proof runs what `dev` runs (DEF-048). It reads with an image's own
# Python, since the hosts that run the proofs promise only Docker.

dev_containers="$(dirname "${BASH_SOURCE[0]}")/../../infra/envs/dev/containers.json"

# Prints one value per line from containers.json, read as `c` by the Python expression
# $2, which yields a list of strings, run in image $1.
read_dev_containers() {
  docker run --rm --interactive "$1" python -c "
import json, sys
c = json.load(sys.stdin)
print('\n'.join($2))
" < "$dev_containers"
}

# Prints the app's command and its arguments, one per line, read in image $1.
dev_app_command() {
  read_dev_containers "$1" 'c["deployed"]["app"]["command"] + c["deployed"]["app"]["args"]'
}

# Prints the stock PostgreSQL image, by digest, that `dev` runs, read in image $1.
dev_postgres_image() {
  read_dev_containers "$1" '[c["postgres"]]'
}
