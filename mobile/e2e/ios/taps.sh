#!/usr/bin/env bash
# Does every tap count? Many taps on the iPhone simulator in the chat and in the Top 10, and what iOS itself says it handed
# to the app: a touch the app never got is the simulator's, one it got without doing anything is the app's.
#
#   bash e2e/ios/taps.sh TwoTickets.app folder
set -u
APP="$1"; mkdir -p "$2/screens"; OUT="$(cd "$2" && pwd)"; PKG=app.ariyoo.twotickets
HERE="$(cd "$(dirname "$0")" && pwd)"
export PATH="$PATH:$HOME/.maestro/bin" MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DRIVER_STARTUP_TIMEOUT=240000
say() { echo "- $(date +%H:%M:%S) $*"; }
node "$HERE/../fake-api.mjs" 4010 "$OUT" > "$OUT/fake-api.log" 2>&1 &
API_PID=$!
trap 'kill $API_PID 2>/dev/null; bash "$HERE/pictures-in-log.sh" "$OUT/screens"' EXIT
UDID=$(xcrun simctl list devices available -j | python3 -c '
import json, sys
print([d["udid"] for ds in json.load(sys.stdin)["devices"].values() for d in ds if d["name"] == "iPhone 17"][-1])')
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl spawn "$UDID" defaults write com.apple.launchservices.schemeapproval "com.apple.CoreSimulator.CoreSimulatorBridge-->twotickets" -string "$PKG"
xcrun simctl install "$UDID" "$APP" || exit 1

tap() { maestro --device "$UDID" test --test-output-dir "$OUT/screens" "$1" > "$OUT/tap.log" 2>&1 || { say "$1 failed: $(grep -E '\[Failed\]|FAILED' "$OUT/tap.log" | head -2 | cut -c1-200)"; return 1; }; }
touches() {  # since when: what iOS handed to the app
  xcrun simctl spawn "$UDID" log show --start "$1" --info --debug --style compact --predicate 'process == "TwoTickets" AND subsystem == "com.apple.UIKit"' > "$OUT/uikit.log" 2>/dev/null
  say "   iOS wrote $(wc -l < "$OUT/uikit.log" | tr -d ' ') lines; touches handed over: $(grep -ciE 'type: 0; subtype: 0' "$OUT/uikit.log"); load $(sysctl -n vm.loadavg)"
}
tap "$HERE/03-tester-login.yaml" || exit 1
say "logged in"

for round in 1 2 3; do
  { echo "appId: $PKG"; echo "---"
    [ $round = 1 ] && printf -- '- openLink: "twotickets://top10"\n- extendedWaitUntil:\n    visible: "Start"\n    timeout: 20000\n- tapOn: "Start"\n- extendedWaitUntil:\n    visible: "WHICH ONES COULD.*"\n    timeout: 20000\n- waitForAnimationToEnd\n'
    for i in 0 1 2 3 4 5; do printf -- '- tapOn:\n    text: "(?!SSID)[^0-9]+, [^.]+"\n    index: %s\n- takeScreenshot: top-%s-%s\n' $i $round $i; done; } > "$OUT/top.yaml"
  since=$(date "+%Y-%m-%d %H:%M:%S"); tap "$OUT/top.yaml"
  say "Top 10, round $round, six taps: $(maestro --device "$UDID" hierarchy 2>/dev/null | grep -oE '[0-9]+ films chosen' | head -1)"
  touches "$since"
  [ $round = 1 ] && head -400 "$OUT/uikit.log" | cut -c1-260 | awk '{ k = $0; gsub(/[0-9a-fx]+/, "", k); if (!s[k]++) print "    " $0 }' | head -25
done

had=$(grep -c '"call":"POST /messages"' "$OUT/requests.jsonl" 2>/dev/null)
printf 'appId: %s\n---\n- openLink: "twotickets://chat/u-friend?name=Meera"\n- extendedWaitUntil:\n    visible: "See you at the 7pm show"\n    timeout: 30000\n- waitForAnimationToEnd\n' "$PKG" > "$OUT/open.yaml"; tap "$OUT/open.yaml"
for i in 1 2 3 4 5 6 7 8; do
  # Odd ones: typed and sent in one go. Even ones: sent by a run of its own, as in the check that lost one.
  printf 'appId: %s\n---\n- tapOn: "(Say hi.*|Message)"\n- inputText: "Hello number %s"\n' "$PKG" $i > "$OUT/type.yaml"
  printf 'appId: %s\n---\n- tapOn: "Send"\n- takeScreenshot: chat-%s\n' "$PKG" $i > "$OUT/send.yaml"
  since=$(date "+%Y-%m-%d %H:%M:%S")
  if [ $((i % 2)) = 1 ]; then tail -2 "$OUT/send.yaml" >> "$OUT/type.yaml"; tap "$OUT/type.yaml"; else tap "$OUT/type.yaml"; since=$(date "+%Y-%m-%d %H:%M:%S"); tap "$OUT/send.yaml"; fi
  now=$(grep -c '"call":"POST /messages"' "$OUT/requests.jsonl" 2>/dev/null)
  say "chat $i: $((now - had)) sent"; [ "$now" = "$had" ] && touches "$since"
  if [ "$now" = "$had" ]; then tap "$OUT/send.yaml"; now=$(grep -c '"call":"POST /messages"' "$OUT/requests.jsonl"); say "   once more: $((now - had)) sent"; fi
  had=$now
done
