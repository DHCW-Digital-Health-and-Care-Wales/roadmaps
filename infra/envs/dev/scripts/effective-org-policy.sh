#!/bin/sh
# Terraform's external data source (org-policies.tf): reads one organisation policy's
# effective policy on the project from the Organization Policy API and returns it as
# {"policy": "<the policy's JSON>"}, for Terraform to judge. Its token comes from the
# metadata server inside Cloud Build, or from gcloud for an operator, and stays in this
# process. Runs in hashicorp/terraform's image: POSIX sh, busybox wget and sed.
#
#   echo '{"project": "...", "constraint": "iam.disableServiceAccountKeyCreation"}' | effective-org-policy.sh
set -eu
# shellcheck source=infra/envs/dev/scripts/google.sh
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

token="$(access_token)"
[ -n "$token" ] || {
  echo "effective-org-policy: no access token" >&2
  exit 1
}

# Fails, and so fails the plan, on any answer but 200.
policy="$(wget -q -O - --header "Authorization: Bearer $token" \
  "https://orgpolicy.googleapis.com/v2/projects/$project/policies/$constraint:getEffectivePolicy")"

# One line, its backslashes and quotes escaped, as the external protocol's one string.
escaped="$(printf '%s' "$policy" | tr -d '\n\r' | sed 's/\\/\\\\/g; s/"/\\"/g')"
printf '{"policy": "%s"}\n' "$escaped"
