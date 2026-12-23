#!/bin/sh
# Terraform's external data source (each environment's org-policies.tf): reads one
# organisation policy's effective policy on the project from the Organization Policy API
# and returns it as {"policy": "<the policy's JSON>"}, for Terraform to judge. An operator's
# gcloud reads it itself, since a token in wget's arguments shows in the process list;
# inside Cloud Build, which has no gcloud, the token is the metadata server's. Runs in
# hashicorp/terraform's image: POSIX sh, busybox wget and sed.
#
#   echo '{"project": "...", "constraint": "iam.managed.disableServiceAccountKeyCreation"}' | effective-org-policy.sh
set -eu
# shellcheck source=infra/scripts/google.sh
. "$(dirname "$0")/google.sh"

query="$(cat)"
project="$(field project)"
constraint="$(field constraint)"
for name in "$project" "$constraint"; do
  case "$name" in
    "" | *[!A-Za-z0-9.:-]*)
      echo "effective-org-policy: a project and a constraint, as plain names" >&2
      exit 1
      ;;
  esac
done

# Either fails, and so fails the plan, on any answer but the policy.
if command -v gcloud > /dev/null 2>&1; then
  policy="$(gcloud org-policies describe "$constraint" --project="$project" --effective --format=json)"
else
  token="$(require_access_token effective-org-policy)"
  policy="$(wget -q -O - --header "Authorization: Bearer $token" \
    "https://orgpolicy.googleapis.com/v2/projects/$project/policies/$constraint:getEffectivePolicy")"
fi

# One line, its backslashes and quotes escaped, as the external protocol's one string.
escaped="$(printf '%s' "$policy" | tr -d '\n\r' | sed 's/\\/\\\\/g; s/"/\\"/g')"
printf '{"policy": "%s"}\n' "$escaped"
