#!/usr/bin/env bash
set -euo pipefail
ref=refs/heads/meteofox-auto-gust
export GIT_AUTHOR_NAME=MeteoFox GIT_COMMITTER_NAME=MeteoFox
export GIT_AUTHOR_EMAIL=actions@users.noreply.github.com GIT_COMMITTER_EMAIL=actions@users.noreply.github.com
# Site and multimodel can finish concurrently. Reconcile against the latest
# accepted snapshot on each attempt, without repeating any model retrieval.
for attempt in 1 2 3 4; do
  dir=$(mktemp -d)
  previous=$(git ls-remote --heads origin "$ref" | cut -f1)
  if [[ -n "$previous" ]]; then
    git fetch --no-tags --depth=1 origin "$previous"
    git archive "$previous" | tar -xf - -C "$dir"
  fi
  python scripts/avisos_rajadas.py "$dir" "$1"
  tree=$(
    export GIT_DIR="$GITHUB_WORKSPACE/.git" GIT_WORK_TREE="$dir" GIT_INDEX_FILE="$dir.index"
    cd "$dir"
    git add --force avisos_rajadas.json signals.json
    git write-tree
  )
  if [[ -n "$previous" && "$tree" == "$(git rev-parse "$previous^{tree}")" ]]; then exit 0; fi
  snapshot=$(git commit-tree "$tree" -m 'Atualizar rajadas AUTO V18')
  if git push --force-with-lease="$ref:$previous" origin "$snapshot:$ref"; then exit 0; fi
  sleep "$attempt"
done
exit 1
