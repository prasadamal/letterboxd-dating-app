#!/usr/bin/env bash
# The App Store pictures: the real iPhone app on the largest iPhone's simulator, with made-up people (sample-api.mjs), so
# 1320 x 2868 as App Store Connect wants them. Run by twotickets-ios-check.yml when started for "pictures". Look at every picture before uploading it.
#
#   bash e2e/ios/store-pictures.sh TwoTickets.app folder
set -u
say() { echo "$(date +%H:%M:%S) $*"; }
APP="$1"; mkdir -p "$2/store"; OUT="$(cd "$2/store" && pwd)"; PKG=app.ariyoo.twotickets; DEVICE="iPhone 17 Pro Max"
HERE="$(cd "$(dirname "$0")" && pwd)"
export PATH="$PATH:$HOME/.maestro/bin" MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DRIVER_STARTUP_TIMEOUT=240000
node "$HERE/sample-api.mjs" 4010 > "$OUT/sample-api.log" 2>&1 &
API_PID=$!
trap 'kill $API_PID 2>/dev/null; bash "$HERE/pictures-in-log.sh" "$OUT"' EXIT

RUNTIME=$(xcrun simctl list runtimes -j | python3 -c '
import json, sys
found = [([int(n) for n in r["version"].split(".")], r["identifier"]) for r in json.load(sys.stdin)["runtimes"] if r["isAvailable"] and "iOS" in r["identifier"]]
print(max(found)[1])')
UDID=$(xcrun simctl create "Store pictures" "$DEVICE" "$RUNTIME") || { echo "There is no $DEVICE here"; exit 1; }
say "starting an $DEVICE"
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl spawn "$UDID" defaults write com.apple.launchservices.schemeapproval "com.apple.CoreSimulator.CoreSimulatorBridge-->twotickets" -string "$PKG"
xcrun simctl status_bar "$UDID" override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3
say "installing the app"
xcrun simctl install "$UDID" "$APP" || exit 1
# A simulator that has just started keeps the Mac so busy that taps and keys get lost. At most five minutes.
for _ in $(seq 20); do [ "$(sysctl -n vm.loadavg | awk '{ print int($2) }')" -lt 15 ] && break; sleep 15; done
say "the Mac's load: $(sysctl -n vm.loadavg)"

failed=0
flow() {
  say "$1"
  if maestro --device "$UDID" test "$HERE/$1.yaml" > "$OUT/$1.log" 2>&1; then return 0; fi
  echo "pictures: $1 failed"; grep -E '\[Failed\]|FAILED|Assertion|not found|not visible' "$OUT/$1.log" | head -3; failed=1
  xcrun simctl io "$UDID" screenshot "$OUT/FAILED-$1.png" > /dev/null 2>&1
}
picture() { sleep 2; xcrun simctl io "$UDID" screenshot "$OUT/$1.png" > /dev/null 2>&1; }

flow 03-tester-login; picture 1-today
curl -fsS http://localhost:4010/answered
# The finished Top 10 of the made-up member lies where the app keeps it (lib/topTen/box.ts).
python3 -c 'import json, sys; json.dump(json.load(open(sys.argv[1]))["top10"], open(sys.argv[2], "w"))' "$HERE/../../../scripts/play-sample.json" "$(xcrun simctl get_app_container "$UDID" "$PKG" data)/Documents/twotickets_top10_2026.json"
flow store-2-results; picture 2-results
flow store-3-you; picture 3-you
flow store-4-compare; picture 4-compare
flow store-5-explore; picture 5-explore
flow store-6-top-10; picture 6-top-10
flow store-7-diary; picture 7-diary
sips -g pixelWidth -g pixelHeight "$OUT/1-today.png" | tail -2
cat "$OUT/sample-api.log"
exit $failed
