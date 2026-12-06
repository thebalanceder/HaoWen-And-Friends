#!/usr/bin/env bash
# Self-check for the freeze gate: fake "now" just before and just after the deadline
# and assert pass / fail. Run from the repo root or from scripts/.
set -uo pipefail

script_dir=$(cd "$(dirname "$0")" && pwd)
gate="$script_dir/freeze-gate.sh"

echo "== self-check for $gate =="

before="2026-12-07T15:58:00Z"   # one minute before
after="2026-12-07T16:00:00Z"    # one minute after

out=$(FREEZE_NOW="$before" FREEZE_AT="2026-12-07T15:59:00Z" bash "$gate") && rc=$? || rc=$?
[ "$rc" -eq 0 ] || { echo "FAIL: before the deadline the gate should pass, rc=$rc"; exit 1; }
echo "$out" | grep -q "min left" || { echo "FAIL: before the deadline the gate should print minutes left"; exit 1; }
echo "before: passes -> $out"

out=$(FREEZE_NOW="$after" FREEZE_AT="2026-12-07T15:59:00Z" bash "$gate" 2>&1) && rc=$? || rc=$?
[ "$rc" -ne 0 ] || { echo "FAIL: after the deadline the gate should fail, rc=0"; exit 1; }
echo "$out" | grep -q "No merges" || { echo "FAIL: after the deadline the gate should print the freeze message"; exit 1; }
echo "after:  fails  -> $out"

echo "self-check passed"
