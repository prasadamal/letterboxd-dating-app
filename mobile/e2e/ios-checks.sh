#!/usr/bin/env bash
# Runs on a Mac in CI (.github/workflows/twotickets-ios-check.yml): installs the real app on an iPhone simulator, built to
# talk to the stand-in server (fake-api.mjs), goes through the screens the way a new member and a reviewer from Apple do,
# and looks for crashes. Writes summary.md; a line with FAIL fails the run. The flows in e2e/maestro are shared with the
# Android check; the ones in e2e/ios are the iPhone's own.
#
#   bash e2e/ios-checks.sh TwoTickets.app results-folder
#   DEVICE="iPhone 17 Pro Max" bash e2e/ios-checks.sh TwoTickets.app results-folder
set -u
APP="$1"; OUT="$2"; PKG=app.ariyoo.twotickets; DEVICE="${DEVICE:-iPhone 17}"
E2E="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT/screens"
OUT="$(cd "$OUT" && pwd)"
SUM="$OUT/summary.md"; : > "$SUM"
say() { echo "$*" | tee -a "$SUM"; }
export PATH="$PATH:$HOME/.maestro/bin"
export MAESTRO_CLI_NO_ANALYTICS=1
# These machines are sometimes slow to start the part of Maestro that taps (it gives up after two minutes otherwise).
export MAESTRO_DRIVER_STARTUP_TIMEOUT=240000
CRASHES="$HOME/Library/Logs/DiagnosticReports"; mkdir -p "$CRASHES"
touch "$OUT/start"

node "$E2E/fake-api.mjs" 4010 "$OUT" > "$OUT/fake-api.log" 2>&1 &
API_PID=$!
trap 'kill $API_PID 2>/dev/null; bash "$E2E/ios/pictures-in-log.sh" "$OUT/screens"' EXIT

# What Apple looks at in the upload itself.
inside() {  # what it shows, command that must succeed
  local what="$1"; shift
  if "$@" > /dev/null 2>&1; then say "- $what: PASS"; else say "- $what: FAIL"; fi
}
lacks() { ! "$@"; }
say "## Inside the app"
inside "The privacy manifest is there and names what the libraries use" sh -c 'plutil -convert xml1 -o - "$0" | grep -q NSPrivacyAccessedAPICategoryUserDefaults' "$APP/PrivacyInfo.xcprivacy"
inside "No developer-only network permission is left" lacks /usr/libexec/PlistBuddy -c "Print :NSBonjourServices" "$APP/Info.plist"
inside "Google's own library is not in it" lacks grep -rqa GIDSignIn "$APP/TwoTickets"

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
# Links into the app open without iOS asking first, and the clock always says 9:41.
xcrun simctl spawn "$UDID" defaults write com.apple.launchservices.schemeapproval "com.apple.CoreSimulator.CoreSimulatorBridge-->twotickets" -string "$PKG"
xcrun simctl status_bar "$UDID" override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3
say "## TwoTickets on $DEVICE, iOS $(xcrun simctl getenv "$UDID" SIMULATOR_RUNTIME_VERSION)"
if xcrun simctl install "$UDID" "$APP" 2> "$OUT/install.txt"; then say "- Installs: PASS"; else say "- Installs: FAIL ($(tail -1 "$OUT/install.txt"))"; exit 0; fi

picture() { xcrun simctl io "$UDID" screenshot "$OUT/screens/$1.png" > /dev/null 2>&1; }
crashed() {  # after what: says so when the app left a crash report since the last look
  sleep 1
  local new; new=$(find "$CRASHES" -name 'TwoTickets*.ips' -newer "$OUT/start" 2>/dev/null | head -1)
  touch "$OUT/start"
  [ -n "$new" ] || return 1
  cp "$new" "$OUT/"
  say "- The app closed by itself ($1): FAIL"
  python3 - "$new" <<'PY' | tee -a "$SUM"
import json, sys
head, _, body = open(sys.argv[1]).read().partition('\n')
report = json.loads(body)
print('    |', report.get('exception', {}).get('type'), report.get('termination', {}).get('indicator', ''), str(report.get('asi', ''))[:400])
images = report.get('usedImages', [])
thread = next((t for t in report.get('threads', []) if t.get('triggered')), {})
for frame in thread.get('frames', [])[:10]:
    print('    |', images[frame['imageIndex']].get('name', '?') if images else '?', frame.get('symbol', frame.get('imageOffset')))
PY
}
tap() {  # name, file: runs one file of taps; once more when Maestro itself did not start (nothing was tapped then)
  local try
  for try in 1 2; do
    maestro --device "$UDID" test --format junit --output "$OUT/$1.xml" --test-output-dir "$OUT/screens" "$2" > "$OUT/$1.log" 2>&1 && return 0
    grep -qE "driver not ready|IOSDriverTimeoutException" "$OUT/$1.log" || return 1
  done
  return 1
}
flow() {  # what it shows, file (in e2e/)
  local name; name="$(basename "$2" .yaml)"
  if tap "$name" "$E2E/$2"; then
    say "- $1: PASS"; crashed "$1"; return 0
  fi
  say "- $1: FAIL"
  grep -E '\[Failed\]|FAILED|Assertion|not found|not visible' "$OUT/$name.log" | head -4 | cut -c1-240 | sed 's/^/    /' >> "$SUM"
  picture "FAILED-$name"
  maestro --device "$UDID" hierarchy 2>/dev/null | grep -oE '"(accessibilityText|text)" *: *"[^"]+"' | sed -E 's/.*: *"(.*)"/\1/' | awk '!seen[$0]++' | head -50 | paste -sd'|' - | cut -c1-900 | sed 's/^/    on screen: /' >> "$SUM"
  crashed "$1"
  # From a fresh start (still logged in), so that a panel left open doesn't fail everything after it.
  xcrun simctl terminate "$UDID" "$PKG" 2>/dev/null; xcrun simctl launch "$UDID" "$PKG" > /dev/null 2>&1; sleep 8
  return 1
}
sent() { grep -c "\"call\":\"$1\"" "$OUT/requests.jsonl" 2>/dev/null; }
exactly() {  # what, call, how many
  local n; n=$(sent "$2")
  if [ "$n" = "$3" ]; then say "- $1: PASS"; else say "- $1: FAIL (the server got $n, wanted $3)"; fi
}

above_keyboard() {  # what, how the typed text begins: the whole box it is in shows above the keyboard
  local where; where=$(maestro --device "$UDID" hierarchy 2>/dev/null | python3 -c '
import json, re, sys
text = sys.stdin.read()
def nodes(node):
    a = node.get("attributes", {})
    box = re.findall(r"-?\d+", a.get("bounds") or "")
    if len(box) == 4: yield {a.get(k) or "" for k in ("text", "accessibilityText", "value")}, int(box[1]), int(box[3])
    for child in node.get("children", []): yield from nodes(child)
found = list(nodes(json.loads(text[text.index("{"):])))
keys = [top for names, top, _ in found if names & {"Typing Predictions", "q", "Q"}]
typed = [end for names, _, end in found if any(n.startswith(sys.argv[1]) for n in names)]
if not keys: print("no keyboard is open")
elif not typed: print("the text is not there")
elif max(typed) > min(keys): print(f"it ends at {max(typed)}, the keyboard begins at {min(keys)}")
else: print("yes")' "$2")
  if [ "$where" = yes ]; then say "- $1: PASS"; else say "- $1: FAIL ($where)"; fi
}

# A cold start, without anything that taps in between.
xcrun simctl launch "$UDID" "$PKG" > "$OUT/launch.txt" 2>&1; sleep 12; picture 00-first-start
if xcrun simctl spawn "$UDID" launchctl list | grep -q "$PKG"; then say "- Opens and stays open: PASS"; else say "- Opens and stays open: FAIL"; fi
crashed "first start"

flow "Welcome, with Apple above Google, and the help" ios/01-ways-in.yaml
flow "Tester login" ios/03-tester-login.yaml
flow "Rating a film with its buttons" maestro/04b-rate.yaml
flow "Rating a film by swiping" ios/04b-swipe.yaml
flow "Every tab opens" ios/04-tabs.yaml
flow "Chat, typing" maestro/05-chat.yaml
flow "Send, then report from the chat's menu" ios/05-chat-report.yaml
[ "$(grep -c 'Tap on "Send"' "$OUT/05-chat-report.log")" -gt 1 ] && say "    (Send was tapped twice)"
exactly "One message arrived" "POST /messages" 1
exactly "One report arrived" "POST /safety/report" 1
flow "Film friends, typing a code" maestro/12-friends.yaml
flow "Top 10 opens" ios/06-top-ten.yaml
flow "A Top 10 of two films, saved to Photos from the share sheet" ios/11-save-picture.yaml
flow "Logging a film, with a long note" ios/13-diary.yaml && above_keyboard "All of the long note shows above the keyboard" "The alibi"
flow "Close leads back from it" ios/13b-diary-close.yaml
flow "Profile, typing" maestro/10-edit-profile.yaml && above_keyboard "That box shows above the keyboard" "Rain and"
flow "Feedback, typing" maestro/08-feedback.yaml && above_keyboard "That box shows above the keyboard too" "Feedback from"
flow "Feedback goes out with the keyboard open" maestro/09-feedback-send.yaml
flow "Settings, and deleting the account" ios/07-delete-account.yaml
exactly "The account was deleted once" "DELETE /safety/account" 1
flow "Google in the browser, and back into the app" ios/08-google.yaml
flow "Apple's button opens iOS's own sign-in, and closing it leads back" ios/09-apple.yaml

# Someone new: from now on the stand-in server knows nobody.
curl -fsS http://localhost:4010/newcomer
if flow "Someone new: the name is filled in, and the Terms are asked for" ios/02-sign-up.yaml; then
  # The box itself: its row also holds the links to the Terms and the Privacy Policy.
  # (Maestro takes only names that begin with MAESTRO_ from here.)
  export MAESTRO_TERMS; MAESTRO_TERMS=$(maestro --device "$UDID" hierarchy 2>/dev/null | python3 -c '
import json, re, sys
text = sys.stdin.read()
def look(node):
    a = node.get("attributes", {})
    if re.match("I.m 18\\+ and accept", a.get("accessibilityText") or a.get("text") or ""):
        x1, y1, x2, y2 = map(int, re.findall(r"-?\d+", a["bounds"]))
        yield f"{x1 + 11},{y1 + 12}"
    for child in node.get("children", []): yield from look(child)
print(next(look(json.loads(text[text.index("{"):])), ""))')
  if [ -n "$MAESTRO_TERMS" ]; then flow "Someone new: the account is made, and the films come" ios/02b-sign-up-done.yaml
  else say "- Someone new: the Terms box was not found: FAIL"; fi
fi

# The smallest iPhone that still gets new iOS versions, and very large text: both buttons have to stay in reach.
RUNTIME=$(xcrun simctl list devices -j | python3 -c '
import json, sys
print(next(r for r, ds in json.load(sys.stdin)["devices"].items() if any(d["udid"] == sys.argv[1] for d in ds)))' "$UDID")
xcrun simctl shutdown "$UDID"
SMALL=$(xcrun simctl create "Small iPhone" com.apple.CoreSimulator.SimDeviceType.iPhone-SE-3rd-generation "$RUNTIME" 2> "$OUT/small.txt")
if [ -n "$SMALL" ]; then
  UDID="$SMALL"
  xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null
  xcrun simctl install "$UDID" "$APP"
  flow "A small iPhone: both buttons and the help are on the welcome screen" ios/10-small.yaml
  xcrun simctl ui "$UDID" content_size extra-extra-extra-large
  flow "The same with the largest ordinary text" ios/10-small.yaml
  picture 10-small-large-text
else say "- A small iPhone could not be made ($(tail -1 "$OUT/small.txt")): not checked"; fi
