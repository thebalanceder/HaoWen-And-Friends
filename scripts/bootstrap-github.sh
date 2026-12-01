#!/usr/bin/env bash
# Run once by the team lead from the repo root after the first push: bash scripts/bootstrap-github.sh
set -euo pipefail
mk() { gh label create "$1" --color "$2" --force >/dev/null && echo "label $1"; }
for n in 1 2 3 4; do mk "b$n" 1f6feb; mk "to:b$n" d93f0b; mk "from:b$n" c5def5; done
mk status:todo ededed; mk status:doing fbca04; mk status:review 0e8a16; mk status:blocked b60205
mk contract 5319e7; mk ticket 006b75
board=$(gh issue create --title "Team board" --body "Daily one-line status from each builder + announcements (contract merged, freeze). See docs/COORDINATION.md.")
gh issue pin "$board"
echo "Board: $board"
echo "Next: Settings > Branches > protect main (require PR + 'guard' checks), and fill .github/allowed-authors.txt"
