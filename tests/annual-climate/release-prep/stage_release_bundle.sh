#!/usr/bin/env bash
# Runs only in isolated CI, no push or deploy. Produces a candidate Git bundle.
set -euo pipefail
src="$(realpath "$1")"
input="$(realpath "$2")"
out="$3"
mkdir -p "$out"; out="$(realpath "$out")"
base="$(git -C "$src" rev-parse HEAD)"
while read -r sha name; do
  actual="$(git -C "$src" rev-parse "HEAD:$name")"
  [[ "$actual" == "$sha" ]] || { echo "Main changed: $name" >&2; exit 1; }
done <<'BASE'
d680ed72972f6c9b2a2c0120d5a639272084af8c index.html
4c1774db9af949af01917afc68ecb3f0d408a4b3 mapa.html
c8b266bb5fa10a43a9830be9fb96b907a9e86522 meteofox_meteograma.js
9c13038660f785a2e4979c01ebab2440d42fb0bb meteofox_meteograma.css
e98ce1d8040c4a3808a126180f3fee73a11c1ae5 .github/workflows/meteofox_site.yml
0b7dc6f309469183424b2829f0b4a837fa4fde03 .github/actions/pages-current-ui/action.yml
94b16e12f0b44d6846b9b0caa1257bc49fbc6c1d scripts/pages_ui_guard.py
6928151fdeeeefd71b534d3c690c151669396862 scripts/validate_pages_assets.py
BASE
cp "$input/site-annual.yml" "$src/.github/workflows/meteofox_site.yml"
cp "$input/pages-current-ui-annual.yml" "$src/.github/actions/pages-current-ui/action.yml"
mkdir -p "$src/docs";cp "$input/annual-climate.md" "$src/docs/annual-climate.md"
cp "$input/annual_refresh_seasonal.py" "$src/scripts/annual_refresh_seasonal.py"
cp "$input/meteofox_annual_seasonal.yml" "$src/.github/workflows/meteofox_annual_seasonal.yml"
cd "$src"
git add -f -- index.html mapa.html meteofox_meteograma.js meteofox_annual.js meteofox_annual_data.js meteofox_annual.css annual_climate annual_land scripts/annual_assets.py scripts/annual_refresh_seasonal.py scripts/pages_ui_guard.py scripts/validate_pages_assets.py .github/workflows/meteofox_site.yml .github/workflows/meteofox_annual_seasonal.yml .github/actions/pages-current-ui/action.yml docs/annual-climate.md
git diff --cached --name-only > "$out/staged-paths.txt"
python - "$out/staged-paths.txt" <<'PY'
import sys
from pathlib import Path
exact={'index.html','mapa.html','meteofox_meteograma.js','meteofox_annual.js','meteofox_annual_data.js','meteofox_annual.css','scripts/annual_assets.py','scripts/annual_refresh_seasonal.py','scripts/pages_ui_guard.py','scripts/validate_pages_assets.py','.github/workflows/meteofox_site.yml','.github/workflows/meteofox_annual_seasonal.yml','.github/actions/pages-current-ui/action.yml','docs/annual-climate.md'}
paths=Path(sys.argv[1]).read_text().splitlines()
assert exact<=set(paths),exact-set(paths)
assert all(p in exact or p.startswith(('annual_climate/','annual_land/')) for p in paths)
print('Candidate files:',len(paths),'Only approved annual scope')
PY
git config user.name "MeteoFox test"
git config user.email "github-actions[bot]@users.noreply.github.com"
git switch -c annual-candidate
git commit -qm "Integrar calendário de clima e tendências anual, dados oficiais e proteção Pages"
commit="$(git rev-parse HEAD)"
[[ "$(git rev-parse HEAD^)" == "$base" ]]
git bundle create "$out/annual-candidate.bundle" annual-candidate "^$base"
git bundle verify "$out/annual-candidate.bundle"
# Reproduce the actual composite checkout's non-cone sparse patterns, not an
# assumed full checkout. This does not touch any meteorological collection.
python - > "$out/sparse-patterns.txt" <<'PY'
from pathlib import Path
s=Path('.github/actions/pages-current-ui/action.yml').read_text().split('sparse-checkout: |\n',1)[1]
for l in s.splitlines():
 if not l.startswith('          '):break
 print(l.strip())
PY
git clone -q --shared --no-checkout "$src" "$out/sparse-test"
git -C "$out/sparse-test" sparse-checkout init --no-cone
git -C "$out/sparse-test" sparse-checkout set --no-cone --stdin < "$out/sparse-patterns.txt"
git -C "$out/sparse-test" checkout -q annual-candidate
expected="$(python scripts/pages_ui_guard.py expected | tail -1)"
actual="$(python "$out/sparse-test/scripts/pages_ui_guard.py" expected | tail -1)"
[[ "$expected" == "$actual" ]]
echo "Composite sparse checkout: exact static digest $actual"
printf '{"base":"%s","candidate":"%s","ui_digest":"%s","publication":false}\n' "$base" "$commit" "${actual##*: }" > "$out/candidate.json"
rm -rf "$out/sparse-test"
(cd "$out";sha256sum annual-candidate.bundle > candidate.sha256)
