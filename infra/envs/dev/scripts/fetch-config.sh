#!/bin/sh
# Downloads one private configuration object from GCS via the JSON API
# (`storage.objects.get` alone), avoiding `gcloud storage cp`'s bucket-level
# `storage.buckets.getStorageLayout` probe (which fails with 403 under the
# single-object IAM condition `dev-variables-only`, DEF-054). Fails closed on any
# invalid argument, missing token, HTTP/network error or empty response without
# writing the destination file. Runs in hashicorp/terraform's image: POSIX sh,
# busybox wget, mktemp and sed.
#
#   fetch-config.sh <bucket> <object> <destination>
set -eu
# shellcheck source=infra/envs/dev/scripts/google.sh
. "$(dirname "$0")/google.sh"

if [ "$#" -ne 3 ]; then
  echo "fetch-config: usage: fetch-config.sh <bucket> <object> <destination>" >&2
  exit 1
fi

bucket="$1"
object="$2"
destination="$3"

case "$bucket" in
  "" | .* | *. | -* | *- | *[!a-z0-9._-]* | *..*)
    echo "fetch-config: invalid bucket name" >&2
    exit 1
    ;;
esac

case "$object" in
  "" | . | ./* | */. | */./* | /* | */ | *//* | *..* | *[!A-Za-z0-9._/-]*)
    echo "fetch-config: invalid object name" >&2
    exit 1
    ;;
esac

if [ -z "$destination" ]; then
  echo "fetch-config: destination path is required" >&2
  exit 1
fi

token="$(access_token)"
case "$token" in
  "" | *[[:space:]]*)
    echo "fetch-config: no access token" >&2
    exit 1
    ;;
esac

dest_dir="$(dirname -- "$destination")"
tmp="$(mktemp "$dest_dir/.fetch-config.XXXXXX")"
cleanup() {
  status=$?
  rm -f -- "$tmp" 2> /dev/null || true
  exit "$status"
}
trap cleanup EXIT

encoded="$(printf '%s' "$object" | sed 's#/#%2F#g')"
# BusyBox wget -q suppresses progress output while still printing HTTP errors to stderr
# and exiting non-zero on any non-2xx response.
wget -q -O "$tmp" --header "Authorization: Bearer $token" \
  "https://storage.googleapis.com/storage/v1/b/$bucket/o/$encoded?alt=media"

if [ ! -s "$tmp" ]; then
  echo "fetch-config: downloaded object is empty" >&2
  exit 1
fi

mv -- "$tmp" "$destination"
