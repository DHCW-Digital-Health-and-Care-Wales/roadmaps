#!/usr/bin/env bash
# Writes project-level IAP settings from IAP_SETTINGS JSON (used by infra/bootstrap-env/
# because hashicorp/google 8.12.0 drops explicit `false` from google_iap_settings;
# STY-162 D5, STY-312 S1/S2).
set -euo pipefail

: "${IAP_SETTINGS:?IAP_SETTINGS must be set}"
: "${PROJECT_ID:?PROJECT_ID must be set}"

settings="$(mktemp)"
trap 'rm -f "$settings"' EXIT
printf '%s' "$IAP_SETTINGS" > "$settings"
gcloud iap settings set "$settings" --project="$PROJECT_ID" --quiet
