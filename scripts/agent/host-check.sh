#!/usr/bin/env bash
# Reports how this machine differs from the set-up docs/operations/agent-host.md gives for
# running agents, with the command that would fix each difference. It only reads: it
# changes nothing, needs no root, and a person decides what to run.
set -euo pipefail

usage() {
  cat <<'USAGE'
Usage: scripts/agent/host-check.sh

Reports what on this machine could stop or slow agents working: automatic reboots, no
`python` or Pillow, a nearly full disk, build cache unused for a week and containers up
for two days or more. It changes nothing; run the commands it prints yourself, for
Ubuntu or Debian, after reading docs/operations/agent-host.md.

  [ok]    as the runbook sets it
  [fix]   differs, with the command that fixes it
  [skip]  could not be checked

Exits 0 whatever it finds; a bad argument exits 2.
USAGE
}

case "${1:-}" in
  "") ;;
  -h | --help)
    usage
    exit 0
    ;;
  *)
    echo "host-check: unknown argument: $1" >&2
    usage >&2
    exit 2
    ;;
esac

DISK_LIMIT_PERCENT=85
STALE_CACHE_LIMIT_GB=5
RUNBOOK=docs/operations/agent-host.md
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

ok() { printf '[ok]    %s\n' "$1"; }
skip() { printf '[skip]  %s\n' "$1"; }
fix() { printf '[fix]   %s\n          %s\n' "$1" "$2"; }

check_reboots() {
  local setting
  # apt's own reading of every file under apt.conf.d; the /b makes any of its spellings
  # of a boolean `true` or `false`, and an unset one, which means off, prints nothing.
  if ! setting=$(apt-config shell reboot Unattended-Upgrade::Automatic-Reboot/b 2>/dev/null); then
    skip "Automatic reboots: apt-config is missing or failed"
  elif [ "$setting" = "reboot='true'" ]; then
    fix "Security updates reboot this machine, even while agents run" \
      "echo 'Unattended-Upgrade::Automatic-Reboot \"false\";' | sudo tee /etc/apt/apt.conf.d/99agent-host"
  else
    ok "Security updates do not reboot this machine"
  fi
  if [ -e /run/reboot-required ]; then
    fix "An installed update needs a reboot: do it once no agent is running" "sudo systemctl reboot"
  fi
}

check_python() {
  if python -c 'import sys; sys.exit(sys.version_info[0] != 3)' 2>/dev/null; then
    ok "python runs Python 3"
  else
    fix "python does not run Python 3" "sudo apt install python-is-python3"
  fi
  if python3 -c 'import PIL' 2>/dev/null; then
    ok "python3 has Pillow"
  else
    fix "python3 has no Pillow, which agents use to inspect images" "sudo apt install python3-pil"
  fi
}

check_disk() {
  local paths=("$root" "${TMPDIR:-/tmp}") docker_root rows percent mount
  if docker_root=$(docker info --format '{{.DockerRootDir}}' 2>/dev/null) && [ -n "$docker_root" ]; then
    paths+=("$docker_root")
  fi
  # One row per filesystem. df fails if it cannot see one path, but still prints the rest.
  rows=$({ df -P "${paths[@]}" 2>/dev/null || true; } |
    awk 'NR > 1 && !seen[$6]++ { sub(/%/, "", $5); print $5, $6 }')
  if [ -z "$rows" ]; then
    skip "Disk space: df failed"
    return
  fi
  while read -r percent mount; do
    if [ "$percent" -ge "$DISK_LIMIT_PERCENT" ]; then
      fix "The disk at $mount is $percent% full" "Follow \"Free disk space\" in $RUNBOOK"
    else
      ok "The disk at $mount is $percent% full"
    fi
  done <<<"$rows"
}

check_build_cache() {
  local rows stale
  # `docker buildx du` ignores the `until` filter that the prune honours, so the age is
  # read from each row: "7 days ago" up to "13 days ago", then weeks, months and years.
  # The prune also keeps cache shared with an image and, however old, the parents of
  # anything it keeps. Parents print as "[id id]".
  if ! rows=$(docker buildx du \
    --format '{{.ID}}|{{.Parents}}|{{.LastUsedAt}}|{{.Shared}}|{{.Size}}' 2>/dev/null); then
    skip "Build cache: docker buildx is missing or failed"
    return
  fi
  stale=$(awk -F'|' '
    function keep(id,    i, count, ids) {
      if (id in kept) return
      kept[id] = 1
      count = split(parents[id], ids, /[][ ]/)
      for (i = 1; i <= count; i++) keep(ids[i])
    }
    BEGIN { gb["B"] = 1e-9; gb["kB"] = 1e-6; gb["MB"] = 1e-3; gb["GB"] = 1; gb["TB"] = 1e3 }
    { parents[$1] = $2; size[$1] = $5 }
    $4 == "true" || $3 !~ /^([7-9]|1[0-9]) days|weeks|months|years/ { pinned[$1] = 1 }
    END {
      for (id in pinned) keep(id)
      for (id in size) {
        if (id in kept) continue
        unit = size[id]
        gsub(/[0-9.]/, "", unit)
        total += size[id] * gb[unit]
      }
      printf "%d", total
    }' <<<"$rows")
  if [ "$stale" -ge "$STALE_CACHE_LIMIT_GB" ]; then
    fix "Docker can free $stale GB of build cache unused for a week" "docker builder prune --filter until=168h"
  else
    ok "Docker can free under $STALE_CACHE_LIMIT_GB GB of build cache unused for a week"
  fi
}

check_containers() {
  local rows name status found=false
  if ! rows=$(docker ps --format '{{.Names}} {{.Status}}' 2>/dev/null); then
    skip "Containers: docker is missing or its daemon did not answer"
    return
  fi
  while read -r name status; do
    # Docker counts in hours up to 47, then in days, weeks, months and years.
    [[ "$status" =~ ^Up\ [0-9]+\ (days|weeks|months|years) ]] || continue
    found=true
    fix "$name: $status; stop it if nothing uses it" "docker stop $name"
  done <<<"$rows"
  [ "$found" = true ] || ok "No container has been up for two days"
}

check_reboots
check_python
check_disk
check_build_cache
check_containers
