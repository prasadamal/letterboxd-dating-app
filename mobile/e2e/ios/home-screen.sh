#!/usr/bin/env bash
# Runs on a Mac in CI (.github/workflows/twotickets-ios-check.yml, "home-screen"): puts the web version on a simulated iPhone's
# Home Screen, opens it from there and looks whether it fills the whole screen (mobile/lib/wholeScreen.web.ts). The page
# reports what the iPhone tells it; nothing goes to the real server. Writes summary.md; a line with FAIL fails the run.
#
#   npm run build:web && bash e2e/ios/home-screen.sh results-folder
set -u
OUT="$1"; DEVICE="${DEVICE:-iPhone 17}"
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT/screens"; OUT="$(cd "$OUT" && pwd)"
SUM="$OUT/summary.md"; : > "$SUM"; REPORTS="$OUT/reports.jsonl"; : > "$REPORTS"
say() { echo "$*" | tee -a "$SUM"; }
export PATH="$PATH:$HOME/.maestro/bin" MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DRIVER_STARTUP_TIMEOUT=240000

node "$HERE/../fake-api.mjs" 4010 "$OUT" > "$OUT/fake-api.log" 2>&1 & API=$!
node "$HERE/home-screen-server.mjs" 4173 4010 "$REPORTS" > "$OUT/web.log" 2>&1 & WEB=$!
trap 'kill $API $WEB 2>/dev/null; bash "$HERE/pictures-in-log.sh" "$OUT/screens"' EXIT

# The newest iOS that has this iPhone.
UDID=$(xcrun simctl list devices available -j | python3 -c '
import json, re, sys
found = []
for runtime, devices in json.load(sys.stdin)["devices"].items():
    version = re.search(r"iOS-([\d-]+)$", runtime)
    found += [([int(n) for n in version[1].split("-")], d["udid"]) for d in devices if version and d["name"] == sys.argv[1]]
print(max(found)[1] if found else "")' "$DEVICE")
[ -n "$UDID" ] || { say "- There is no $DEVICE on this machine: FAIL"; exit 0; }
xcrun simctl boot "$UDID" 2>/dev/null; xcrun simctl bootstatus "$UDID" -b > /dev/null
say "## The web version on $DEVICE's Home Screen, iOS $(xcrun simctl getenv "$UDID" SIMULATOR_RUNTIME_VERSION)"

for try in 1 2; do
  maestro --device "$UDID" test --test-output-dir "$OUT/screens" "$HERE/20-home-screen.yaml" > "$OUT/taps.log" 2>&1 && break
  grep -qE "driver not ready|IOSDriverTimeoutException" "$OUT/taps.log" || break
done
echo "::group::taps"; tail -70 "$OUT/taps.log"; echo "::endgroup::"
# Maestro's own pictures beside the ones by name, for pictures-in-log.sh.
find "$OUT/screens" -path '*takeScreenshot*' -name '*.png' -exec cp {} "$OUT/screens/" \;
sleep 4; xcrun simctl io "$UDID" screenshot "$OUT/screens/13-end.png" > /dev/null 2>&1

python3 - "$REPORTS" <<'PY' | tee -a "$SUM"
import json, sys
app = [r for r in map(json.loads, open(sys.argv[1]).read().splitlines()) if r['homeScreen']]
typed = [i for i, r in enumerate(app) if r['typing']]
whole = lambda r: r['app'] == r['screen'] and r['menuBarEnds'] is not None and r['screen'] - r['menuBarEnds'] <= 40
def say(shows, among, fits):
    good = next((r for r in reversed(among) if fits(r)), None)
    print(f"- {shows}: {'PASS' if good else 'FAIL'}")
    print('    the page says:', json.dumps(good or (among[-1] if among else 'nothing')))
say('Opened from the Home Screen, without Safari', app, lambda r: True)
say('The app fills the whole screen, and the menu bar stands at its bottom', app[:typed[0]] if typed else app, whole)
say('A question stands in the middle of the whole screen', app, lambda r: r['question'] is not None and abs(r['question'] - r['screen'] / 2) <= 3)
say('With the keyboard open the app ends above it', [app[i] for i in typed], lambda r: r['visual'] < r['screen'] - 150 and r['app'] <= r['visual'] + 2)
say('Without the keyboard it fills the whole screen again', app[typed[-1] + 1:] if typed else [], whole)
PY
