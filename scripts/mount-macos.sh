#!/bin/bash
set -euo pipefail
out="$PWD/test-results/mac"
mkdir -p "$out"
product="$PWD/artifacts/macos"
mount_dir="$(mktemp -d "${RUNNER_TEMP:-/tmp}/GeoRisiko-volume.XXXXXX")"
installed="$(mktemp -d "${RUNNER_TEMP:-/tmp}/GeoRisiko-install.XXXXXX")"
app="$installed/GeoRisiko G6.9.2.1.app"
exec > >(tee "$out/installation.log") 2>&1
uname -a
sw_vers
system_profiler SPHardwareDataType SPDisplaysDataType | sed -E '/Serial Number|Hardware UUID|Provisioning UDID/d'
test "$(uname -m)" = "arm64"
hdiutil verify "$product/GeoRisiko-G6.9.2.1-macOS-arm64.dmg"
hdiutil attach -readonly -nobrowse -mountpoint "$mount_dir" "$product/GeoRisiko-G6.9.2.1-macOS-arm64.dmg"
trap 'hdiutil detach "$mount_dir" >/dev/null 2>&1 || true' EXIT
test "$(readlink "$mount_dir/Applications")" = "/Applications"
ditto "$mount_dir/GeoRisiko G6.9.2.1.app" "$app"
hdiutil detach "$mount_dir"
trap - EXIT
ditto -x -k "$product/GeoRisiko-G6.9.2.1-macOS-arm64-app.zip" "$installed/zip"
for bundle in "$app" "$installed/zip/GeoRisiko G6.9.2.1.app"; do
  /usr/libexec/PlistBuddy -c "Print :LSMinimumSystemVersion" "$bundle/Contents/Info.plist"
  test -s "$bundle/Contents/Resources/app.asar"
  test -s "$bundle/Contents/Resources/icon.icns" || find "$bundle/Contents/Resources" -maxdepth 1 -iname '*.icns' | grep -q .
  test "$(lipo -archs "$bundle/Contents/MacOS/GeoRisiko G6.9.2.1")" = arm64
  codesign --verify --deep --strict --verbose=2 "$bundle"
  codesign -dv --verbose=4 "$bundle" 2>&1 | grep -E 'Signature=adhoc|Identifier=|Runtime Version'
done
python3 - "$app" "$product" <<'PYDATA'
import json, os, sys
from pathlib import Path
app,product=map(Path,sys.argv[1:])
packs={p.name:p.stat().st_size for p in [*product.glob('GeoRisiko-G6.9.2.1-*'),Path('artifacts/GeoRisiko-G6.9.2.1-Web-Test.html') ] if p.is_file()}
installed=sum(p.stat().st_size for p in app.rglob('*') if p.is_file() and not p.is_symlink())
assets=Path('public/data')
data={name:sum(p.stat().st_size for p in paths) for name,paths in {
 'global':[assets/'g6/earth-day.webp',assets/'g5/earth-material.webp',assets/'relief.i16',assets/'earth.webp',assets/'earth-base.webp',assets/'earth-atlas.webp'],
 'regionalG69':[assets/'north-europe.webp',*list((assets/'g69').glob('*'))]}.items()}
Path('test-results/G65').mkdir(exist_ok=True,parents=True)
Path('test-results/G65/Dateigroessen.json').write_text(json.dumps(dict(products=packs,installed=installed,data=data)))
PYDATA
cmp "$app/Contents/Resources/app.asar" "$installed/zip/GeoRisiko G6.9.2.1.app/Contents/Resources/app.asar"
# Ask Gatekeeper about a separate download-marked copy without modifying the launch copy or the policy.
quarantined="$installed/zip/GeoRisiko G6.9.2.1.app"
xattr -w com.apple.quarantine "0083;$(printf '%x' "$(date +%s)");GeoRisiko-QA;" "$quarantined"
xattr -p com.apple.quarantine "$quarantined"
if spctl --assess --type execute --verbose=4 "$quarantined"; then
  echo "Gatekeeper-Bewertung der Quarantänekopie auf diesem Runner: akzeptiert."
else
  echo "Gatekeeper-Bewertung der Quarantänekopie auf diesem Runner: abgelehnt (Status $?)."
fi
shasum -a 256 "$product/GeoRisiko-G6.9.2.1-macOS-arm64.dmg" "$product/GeoRisiko-G6.9.2.1-macOS-arm64-app.zip" artifacts/GeoRisiko-G6.9.2.1-Web-Test.html > "$out/SHA256.txt"
# LaunchServices uses the same launch mechanism as Finder. Quit gracefully before the instrumented run.
open -n "$app"
swift scripts/check-launch.swift "$app"
echo "LaunchServices-Start und Beenden der vom ausgeworfenen DMG kopierten App bestätigt."
printf '%s\n' "$app/Contents/MacOS/GeoRisiko G6.9.2.1" > "$out/executable-path.txt"
