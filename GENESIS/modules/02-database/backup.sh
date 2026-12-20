#!/usr/bin/env bash
# Full database dump includes dependencies such as public.profiles. Local sandbox only.
set -euo pipefail
umask 077
[[ ${PGHOST:-} =~ ^/tmp/genesis02\.[a-zA-Z0-9]+$ && -O "$PGHOST" && -S "$PGHOST/.s.PGSQL.55432" ]] || exit 2
unset PGHOSTADDR PGSERVICE PGOPTIONS
export PGPORT=55432
[[ $2 =~ ^[a-z][a-z0-9_]*$ ]] || exit 2
case "$1" in
  backup)
    [[ ! -e "$3" && ! -e "$3.sha256" ]] || exit 2
    pg_dump -Fc -d "$2" -f "$3"
    sha256sum "$3" > "$3.sha256";;
  restore)
    [[ $(sha256sum "$3" | cut -d' ' -f1) == $(cut -d' ' -f1 "$3.sha256") ]] || exit 2
    createdb "$2"
    pg_restore --exit-on-error --single-transaction -d "$2" "$3"
    psql -Xq -v ON_ERROR_STOP=1 -d "$2" -f "$(dirname "$0")/tests/verify.sql";;
  *) exit 2;;
esac
