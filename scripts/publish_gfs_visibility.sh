#!/usr/bin/env bash
set -euo pipefail
ref=refs/heads/meteofox-gfs-visibility
root="$RUNNER_TEMP/gfs-visibility"
mkdir -p "$root"
base=$(git ls-remote --heads origin "$ref" | cut -f1)
parents=()
if [[ -n "$base" ]]; then
  git fetch --depth=1 origin "$base"
  git archive "$base" | tar -xf - -C "$root"
  parents=(-p "$base")
fi
# Retain partial fields for the current normal RUN only.
if [[ -d "$root/pending" ]]; then
  stamp=$(date -u -d "${CYCLE%Z}:00Z" +%Y%m%d%H)
  find "$root/pending" -mindepth 1 -maxdepth 1 -type d ! -name "$stamp" -exec rm -rf {} +
fi
status=0
python scripts/gfs_visibility.py "$CYCLE" "$root" || status=$?
export GIT_INDEX_FILE="$RUNNER_TEMP/gfs-visibility-index"
if [[ -n "$base" ]]; then git read-tree "$base"; fi
if (( status )); then
  git --work-tree="$root" add -f -A -- pending
else
  git --work-tree="$root" add -f -A
fi
tree=$(git write-tree)
if [[ -n "$base" && "$tree" == "$(git rev-parse "$base^{tree}")" ]]; then exit "$status"; fi
git config user.name MeteoFox
git config user.email actions@users.noreply.github.com
commit=$(git commit-tree "$tree" "${parents[@]}" -m "GFS VIS $CYCLE · status $status")
git push origin "$commit:$ref"
exit "$status"
