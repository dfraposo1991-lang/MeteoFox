#!/usr/bin/env bash
set -euo pipefail
ref=refs/heads/meteofox-gfs-hourly
cycle=$(date -u -d "${CYCLE%Z}:00Z" +%Y%m%d%H)
root="$RUNNER_TEMP/hourly"
mkdir -p "$root"
parents=()
remote=$(git ls-remote --heads origin "$ref")
if [[ -n "$remote" ]]; then
  git fetch --depth=1 origin "$ref"
  git archive FETCH_HEAD | tar -xf - -C "$root"
  if [[ -f "$root/cycle" && $(cat "$root/cycle") -ge "$cycle" ]]; then
    test -s "$root/B-$cycle.json"
    exit 0
  fi
  parents=(-p FETCH_HEAD)
fi
mkdir -p "$root/pending"
find "$root/pending" -name '*.npy' ! -name "$cycle-*.npy" -delete
status=0
python scripts/gfs_hourly.py "$cycle" "$root" || status=$?
if (( status == 0 )); then
  find "$root/pending" -name '*.npy' -delete
fi
export GIT_INDEX_FILE="$RUNNER_TEMP/gfs-index"
if (( status != 0 )) && (( ${#parents[@]} )); then git read-tree FETCH_HEAD; fi
# Never publish partially generated products on failure.
if (( status )); then
  git --work-tree="$root" add -f -A -- pending
else
  git --work-tree="$root" add -f -A
fi
tree=$(git write-tree)
if (( ${#parents[@]} )) && [[ "$tree" == "$(git rev-parse 'FETCH_HEAD^{tree}')" ]]; then exit "$status"; fi
git config user.name MeteoFox
git config user.email actions@users.noreply.github.com
commit=$(git commit-tree "$tree" "${parents[@]}" -m "GFS $cycle · status $status")
git push origin "$commit:$ref"
exit "$status"
