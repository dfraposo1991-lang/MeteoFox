#!/usr/bin/env bash
# List only current producer artifacts. Emit newly extracted paths, one per line.
set -euo pipefail
for cycle in "$@"; do
  if [[ "$cycle" < "$AUTO_MIN_CYCLE" ]]; then continue; fi
  for field in tp54 profiles54 tpb54 tp mucape; do
    name="meteofox-v16d-ifs-$cycle-$field"
    ids=$(gh api --paginate -X GET "repos/$GITHUB_REPOSITORY/actions/artifacts" -f name="$name" -f per_page=100 --jq '.artifacts[] | select(.expired==false) | .id') || { echo "Artefactos IFS indisponíveis: $name" >&2; continue; }
    for id in $ids; do
      [[ ! -f "$CACHE/imported/$cycle-$id" && ! -f "$RUNNER_TEMP/markers/$cycle-$id" ]] || continue
      path="$SHARED/ifs-$id"
      mkdir -p "$path"
      if gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/$id/zip" > "$path.zip"; then
        if unzip -oq "$path.zip" -d "$path"; then
          touch "$RUNNER_TEMP/markers/$cycle-$id"
          echo "$path"
        else
          rm -rf "$path"
        fi
      fi
      rm -f "$path.zip"
    done
  done
done
