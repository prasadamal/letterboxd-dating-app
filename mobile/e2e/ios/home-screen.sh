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

texts() { maestro --device "$UDID" hierarchy 2>/dev/null | grep -oE '"(accessibilityText|text)" *: *"[^"]+"' | sed -E 's/.*: *"(.*)"/\1/' | awk '!seen[$0]++' | head -80 | paste -sd'|' - | cut -c1-1800; }
picture() { xcrun simctl io "$UDID" screenshot "$OUT/screens/$1.png" > /dev/null 2>&1; }
flow() {  # what it shows, file (in home-screen/)
  local name try; name="$(basename "$2" .yaml)"
  for try in 1 2; do
    if maestro --device "$UDID" test --test-output-dir "$OUT/screens" "$HERE/home-screen/$2" > "$OUT/$name.log" 2>&1; then say "- $1: PASS"; return 0; fi
    grep -qE "driver not ready|IOSDriverTimeoutException" "$OUT/$name.log" || break
  done
  say "- $1: FAIL"
  grep -E '\[Failed\]|FAILED|Assertion|not found|not visible' "$OUT/$name.log" | head -4 | cut -c1-240 | sed 's/^/    /' >> "$SUM"
  picture "FAILED-$name"
  echo "::group::$name"; tail -40 "$OUT/$name.log"; echo "::endgroup::"
  echo "    on screen: $(texts)" >> "$SUM"
  return 1
}
# What the page said since line $FROM: one report a second from the app on the Home Screen. Waits for one that fits.
FROM=0
says() {  # what it shows, seconds to wait, a Python test of the report r
  python3 - "$REPORTS" "$FROM" "$1" "$2" "$3" <<'PY' | tee -a "$SUM"
import json, sys, time
path, start, shows, seconds, test = sys.argv[1], int(sys.argv[2]), sys.argv[3], int(sys.argv[4]), sys.argv[5]
end = time.time() + seconds
while True:
    seen = [r for r in map(json.loads, open(path).read().splitlines()[start:]) if r['homeScreen']]
    good = next((r for r in reversed(seen) if eval(test, {'r': r, 'abs': abs})), None)
    if good or time.time() > end:
        break
    time.sleep(1)
print(f"- {shows}: {'PASS' if good else 'FAIL'}")
print('    the page says:', json.dumps(good or (seen[-1] if seen else 'nothing: it was not opened from the Home Screen')))
PY
}
here() { FROM=$(wc -l < "$REPORTS" | tr -d ' '); }

# A step that fails doesn't end the check: what the next ones show says more about it.
flow "The page opens in Safari" 1-safari.yaml
flow "Safari's menu" 2-menu.yaml; echo "    $(texts)"
flow "Share, Add to Home Screen" 3-share.yaml; echo "    $(texts)"
flow "Added" 4-add.yaml
here
flow "Tapped on the Home Screen" 5-open.yaml || { echo "    $(texts)"; exit 0; }
says "It opens as an app, without Safari's bars" 60 "True"
sleep 4; picture 5-today
here
WHOLE="r['app'] == r['screen'] and r['menuBarEnds'] is not None and r['screen'] - r['menuBarEnds'] <= 40"
says "The app fills the whole screen, and the menu bar stands at its bottom" 8 "$WHOLE"
echo "    $(texts)"
flow "A tap on the day streak" 6-question.yaml; sleep 2; picture 6-question
says "The question stands in the middle of the whole screen" 6 "r['question'] is not None and abs(r['question'] - r['screen'] / 2) <= 3"
here
flow "Explore, and a tap on its search box" 7-keyboard.yaml; sleep 2; picture 7-keyboard
says "With the keyboard open the app ends above it" 6 "r['typing'] and r['visual'] < r['screen'] - 150 and r['app'] <= r['visual'] + 2"
flow "Out of the search box" 8-keyboard-gone.yaml; sleep 2; picture 8-keyboard-gone
here
says "Without the keyboard the app fills the whole screen again" 8 "not r['typing'] and $WHOLE"
