#!/bin/sh
# Runs every end-to-end check one after the other; stops at the first one that fails.
cd "$(dirname "$0")/e2e" || exit 1
out=$(mktemp) || exit 1
trap 'rm -f "$out"' EXIT
for t in t1-smoke t2-inline t3-watch t4-pages t5-search t6-library t7-errors t8-browse t9-hls t10-feedback; do
  echo "=== $t"
  node "$t.js" > "$out" 2>&1
  rc=$?
  grep -E "FAIL|passed|crashed|SKIP" "$out"
  if [ "$rc" -ne 0 ]; then echo "$t failed (exit $rc)"; exit 1; fi
done
