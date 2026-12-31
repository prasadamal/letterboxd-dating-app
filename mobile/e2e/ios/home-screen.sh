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

flow() {  # what it shows, file
  local name try; name="$(basename "$2" .yaml)"
  for try in 1 2; do
    if maestro --device "$UDID" test --test-output-dir "$OUT/screens" "$HERE/$2" > "$OUT/$name.log" 2>&1; then say "- $1: PASS"; return 0; fi
    grep -qE "driver not ready|IOSDriverTimeoutException" "$OUT/$name.log" || break
  done
  say "- $1: FAIL"
  grep -E '\[Failed\]|FAILED|Assertion|not found|not visible' "$OUT/$name.log" | head -4 | cut -c1-240 | sed 's/^/    /' >> "$SUM"
  xcrun simctl io "$UDID" screenshot "$OUT/screens/FAILED-$name.png" > /dev/null 2>&1
  maestro --device "$UDID" hierarchy 2>/dev/null | grep -oE '"(accessibilityText|text)" *: *"[^"]+"' | sed -E 's/.*: *"(.*)"/\1/' | awk '!seen[$0]++' | head -80 | paste -sd'|' - | cut -c1-1800 | sed 's/^/    on screen: /' >> "$SUM"
  return 1
}
flow "Put on the Home Screen from Safari" 20-home-screen-add.yaml || exit 0
SAFARI_LINES=$(wc -l < "$REPORTS")
flow "Opened from the Home Screen" 21-home-screen-open.yaml || exit 0
xcrun simctl io "$UDID" screenshot "$OUT/screens/today-whole.png" > /dev/null 2>&1
sleep 3
measure() {  # what it shows
  python3 - "$REPORTS" "$SAFARI_LINES" "$1" <<'PY' | tee -a "$SUM"
import json, sys
lines = [json.loads(l) for l in open(sys.argv[1]).read().splitlines()[int(sys.argv[2]):]]
last = next((l for l in reversed(lines) if l['homeScreen']), None)
if not last:
    print(f'- {sys.argv[3]}: FAIL (the page did not say it was opened from the Home Screen)')
else:
    good = last['app'] == last['screen'] and last['menuBarEnds'] is not None and last['screen'] - last['menuBarEnds'] <= 40
    print(f"- {sys.argv[3]}: {'PASS' if good else 'FAIL'} (screen {last['screen']}, app {last['app']}, menu bar ends at {last['menuBarEnds']})")
    print('    what the iPhone tells the page:', json.dumps(last))
PY
}
measure "The app fills the whole screen and the menu bar stands at its bottom"
flow "A question, the search box and its keyboard" 22-home-screen-use.yaml
sleep 3
measure "The whole height is back after the keyboard"
