#!/usr/bin/env bash
set -euo pipefail
ref=refs/heads/meteofox-gfs-hourly
cycle=$(date -u -d "${CYCLE%Z}:00Z" +%Y%m%d%H)
root="$RUNNER_TEMP/hourly"
horizon=${1:-120}
[[ "$horizon" == 54 || "$horizon" == 120 ]]
mkdir -p "$root"
# Both steps run on the same runner. Restore once and keep the exact local SHA
# even if the intervening regional workflow has since changed FETCH_HEAD.
state="$RUNNER_TEMP/gfs-base"
if [[ ! -f "$state" ]]; then
  remote=$(git ls-remote --heads origin "$ref")
  if [[ -n "$remote" ]]; then
    git fetch --depth=1 origin "$ref"
    git archive FETCH_HEAD | tar -xf - -C "$root"
    git rev-parse FETCH_HEAD > "$state"
  else
    : > "$state"
  fi
fi
base=$(cat "$state")
parents=()
if [[ -n "$base" ]]; then parents=(-p "$base"); fi
if [[ -f "$root/cycle" && $(cat "$root/cycle") > "$cycle" ]]; then exit 0; fi
mkdir -p "$root/pending"
# Keep both the current native rain cache and the shared-run VIS staging.
find "$root/pending" -maxdepth 1 -name '*.npy' ! -name "*-$cycle-*.npy" ! -name "$cycle-*.npy" -delete
for product in visibility ceiling; do
  if [[ -d "$root/pending/$product" ]]; then
    find "$root/pending/$product" -mindepth 1 -maxdepth 1 -type d ! -name "$cycle" -exec rm -rf {} +
  fi
done
status=0
python scripts/gfs_hourly.py "$cycle" "$root" "$horizon" || status=$?
if (( status == 0 && horizon == 120 )); then
  find "$root/pending" -maxdepth 1 -name '*.npy' -delete
fi
export GIT_INDEX_FILE="$RUNNER_TEMP/gfs-index-$horizon"
if [[ -n "$base" ]]; then git read-tree "$base"; fi
# If any lead fails, preserve every published blob, including the +54 handoff.
if (( status )); then
  git --work-tree="$root" add -f -A -- pending
else
  git --work-tree="$root" add -f -A
fi
tree=$(git write-tree)
if [[ -n "$base" && "$tree" == "$(git rev-parse "$base^{tree}")" ]]; then exit "$status"; fi
git config user.name MeteoFox
git config user.email actions@users.noreply.github.com
commit=$(git commit-tree "$tree" "${parents[@]}" -m "GFS $cycle +$horizon · status $status")
git push origin "$commit:$ref"
echo "$commit" > "$state"
exit "$status"
