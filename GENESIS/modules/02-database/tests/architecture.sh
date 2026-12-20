#!/usr/bin/env bash
# Test with the reviewed architecture tree before its PR lands, without changing this checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
ref=${1:-261040a43379ca3f14170cbe56778cb85403b69f}
git -C ../../.. archive "$ref" GENESIS | tar -x -C "$stage"
cp -R . "$stage/GENESIS/modules/02-database/"
(
 cd "$stage/GENESIS"
 npm ci --ignore-scripts --no-audit --no-fund
 npm run check
 node --test --test-isolation=none tests/*.test.mjs modules/02-database/*.test.mjs
)
GENESIS_DIST="$stage/GENESIS/dist" bash tests/run.sh
