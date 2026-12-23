# shellcheck shell=sh
# Shared by the environments' scripts (Terraform external data sources and `dev`'s
# infra-apply config fetch), sourced, never run: the external protocol's query fields,
# access-token acquisition (from gcloud for an operator or the metadata server inside
# Cloud Build, kept in the calling script's process) and GCS JSON API object URLs.
# POSIX sh, busybox wget and sed, as hashicorp/terraform's image has.

# field <name>: the query's string field <name>; the query is in $query.
field() {
  # shellcheck disable=SC2154 # the sourcing script sets query
  printf '%s' "$query" | sed -n "s/.*\"$1\" *: *\"\\([^\"]*\\)\".*/\\1/p"
}

access_token() {
  if command -v gcloud > /dev/null 2>&1; then
    gcloud auth print-access-token
  else
    wget -q -O - --header 'Metadata-Flavor: Google' \
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token' \
      | sed -n 's/.*"access_token" *: *"\([^"]*\)".*/\1/p'
  fi
}

# require_access_token <caller>: prints a non-empty, whitespace-free token or returns 1
# without logging the token value.
require_access_token() {
  _token="$(access_token)"
  case "$_token" in
    "" | *[[:space:]]*)
      unset _token
      echo "$1: no access token" >&2
      return 1
      ;;
  esac
  printf '%s\n' "$_token"
  unset _token
}

# encode_object <object>: percent-encodes path separators for the GCS JSON API.
encode_object() {
  printf '%s' "$1" | sed 's#/#%2F#g'
}

# gcs_listing_url <bucket> <prefix>: GCS JSON API object-listing URL for one prefix.
gcs_listing_url() {
  printf 'https://storage.googleapis.com/storage/v1/b/%s/o?prefix=%s&fields=items(name)\n' \
    "$1" "$(encode_object "$2")"
}

# gcs_object_url <bucket> <object>: GCS JSON API media URL for one object.
gcs_object_url() {
  printf 'https://storage.googleapis.com/storage/v1/b/%s/o/%s?alt=media\n' \
    "$1" "$(encode_object "$2")"
}
