# Shared by the external data sources' scripts here, sourced, never run: the external
# protocol's query fields, and an access token from gcloud for an operator or from the
# metadata server inside Cloud Build, which stays in the calling script's process.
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
