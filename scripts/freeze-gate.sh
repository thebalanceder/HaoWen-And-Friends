#!/usr/bin/env bash
# Code-freeze gate: passes before FREEZE_AT (UTC), fails from it on.
# FREEZE_NOW overrides "now" so the self-check can fake times either side.
set -euo pipefail

: "${FREEZE_AT:?set FREEZE_AT to the freeze deadline in UTC, e.g. 2026-12-07T15:59:00Z}"
now="${FREEZE_NOW:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"
myt=$(TZ=Asia/Kuala_Lumpur date -d "$FREEZE_AT" '+%Y-%m-%d %H:%M MYT')

deadline=$(date -u -d "$FREEZE_AT" +%s)
now_s=$(date -u -d "$now" +%s)

if (( now_s < deadline )); then
  echo "Freeze at $myt, $(( (deadline - now_s) / 60 )) min left"
else
  echo "::error::Code freeze since $myt. No merges."
  exit 1
fi
