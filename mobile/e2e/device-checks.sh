#!/usr/bin/env bash
# Runs on an Android emulator in CI (.github/workflows/twotickets-device-check.yml): installs the real app, built
# to talk to the stand-in server (fake-api.mjs), goes through the screens people type on, and checks that the
# keyboard never covers what they need next. Also: cold start, reopening after Android closed the app, dark and
# large text, a stress test, crashes, and Google sign-in going on in the browser when its own window can't. Writes summary.md; a line with FAIL fails
# the run.
#
# Last: a push message from Firebase, and quick updates (make-updates.mjs) from a stand-in for Expo's update server.
#
#   bash e2e/device-checks.sh app.apk results-folder [updates-folder]
set -u
APK="$1"; OUT="$2"; UPDATES="${3:-}"; PKG=app.ariyoo.twotickets
E2E="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT/screens"
SUM="$OUT/summary.md"; : > "$SUM"
say() { echo "$*" | tee -a "$SUM"; }
export PATH="$PATH:$HOME/.maestro/bin"
export MAESTRO_CLI_NO_ANALYTICS=1

node "$E2E/fake-api.mjs" 4010 "$OUT" "$UPDATES" > "$OUT/fake-api.log" 2>&1 &
API_PID=$!
trap 'kill $API_PID 2>/dev/null' EXIT

say "## TwoTickets on Android $(adb shell getprop ro.build.version.release | tr -d '\r') ($(adb shell wm size | tr -d '\r' | sed 's/.*: //'))"
# The emulator's own home app sometimes freezes on a slow machine; hide its pop-up (crashes still show in logcat).
adb shell settings put global hide_error_dialogs 1
adb shell settings put secure show_ime_with_hard_keyboard 1
sleep 15
adb logcat -c
if adb install -r "$APK" > "$OUT/install.txt" 2>&1; then say "- Installs: PASS"; else say "- Installs: FAIL ($(tail -1 "$OUT/install.txt"))"; exit 0; fi
# The test build carries a made-up google-services.json, so the app would ask to send notifications in the middle of a check.
allow_notifications() { adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS > /dev/null 2>&1; }
allow_notifications

texts() {  # what is on screen now, for the log when a step fails
  adb shell uiautomator dump /sdcard/now.xml > /dev/null 2>&1
  adb shell cat /sdcard/now.xml 2>/dev/null | grep -oE '(text|content-desc)="[^"]+"' | sed -E 's/^[a-z-]+="(.*)"$/\1/' | head -60 | paste -sd'|' -
}
crashlog() {  # name: a crash or JavaScript error since the last look
  adb logcat -d > "$OUT/logcat-$1.txt" 2>/dev/null
  grep -A12 -E "FATAL EXCEPTION|ReactNativeJS.*(Error|Exception)" "$OUT/logcat-$1.txt" | grep -v "could not register this phone" | head -30 | cut -c1-300 | sed 's/^/    | /' >> "$SUM"
  # The phone side can crash without a Java exception, or Android can close the app: say which.
  grep -E "Fatal signal|F DEBUG +: +(signal|Cause|#0[0-9])|(Killing|Process|died|Force).*$PKG|$PKG.*(died|crash)" "$OUT/logcat-$1.txt" | tail -25 | cut -c1-240 | sed 's/^/    | /' >> "$SUM"
  adb logcat -c
}
flow() {  # what it shows, file
  local name="${2%.yaml}"
  if maestro test --format junit --output "$OUT/$name.xml" --test-output-dir "$OUT/screens" "$E2E/maestro/$2" > "$OUT/$name.log" 2>&1; then
    say "- $1: PASS"; return 0
  fi
  say "- $1: FAIL"
  grep -E '\[Failed\]|Assertion|not found' "$OUT/$name.log" | head -4 | cut -c1-240 | sed 's/^/    /' >> "$SUM"
  say "    on screen: $(texts)"
  adb exec-out screencap -p > "$OUT/screens/FAILED-$name.png"
  crashlog "$name"
  return 1
}
keyboard() {  # what must be above the keyboard, text pattern, short name
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb pull /sdcard/ui.xml "$OUT/$3-ui.xml" > /dev/null 2>&1
  { adb shell dumpsys window windows; adb shell dumpsys window; adb shell dumpsys input_method; } > "$OUT/$3-window.txt" 2>&1
  adb exec-out screencap -p > "$OUT/screens/$3-keyboard.png"
  say "- $(python3 "$E2E/keyboard_check.py" "$OUT/$3-ui.xml" "$OUT/$3-window.txt" "$2" "$1")"
}
sent() { grep -c "\"call\":\"$1\"" "$OUT/requests.jsonl" 2>/dev/null; }
exactly() {  # what, call, how many
  local n; n=$(sent "$2")
  if [ "$n" = "$3" ]; then say "- $1: PASS"; else say "- $1: FAIL (the server got $n, wanted $3)"; fi
}

times=""
for i in 1 2 3; do
  adb shell am force-stop $PKG; sleep 2
  t=$(adb shell am start -W -n $PKG/.MainActivity 2>/dev/null | tr -d '\r' | awk -F': ' '/TotalTime/ {print $2}')
  times="$times ${t:-?}"; sleep 5
done
say "- Opens in (ms, three times):$times"

if flow "Sign-up opens" 01-signup.yaml; then
  keyboard "sign-up's Continue button" '^Continue$' signup-name
  say "- $(python3 - "$OUT/signup-name-ui.xml" <<'PY'
import re, sys, xml.etree.ElementTree as ET
boxes = [list(map(int, re.findall(r'\d+', n.get('bounds')))) for n in ET.parse(sys.argv[1]).iter('node') if n.get('class') == 'android.widget.EditText']
same = len(boxes) == 2 and boxes[0][0] == boxes[1][0] and boxes[0][2] == boxes[1][2]
print(f"The name and age boxes start and end together: {'PASS' if same else 'FAIL'} ({boxes})")
PY
)"
  flow "Continue works with the keyboard open" 02-signup-continue.yaml
fi
if flow "Tester log-in page" 03-login.yaml; then
  keyboard "the password box" '^(Password|•+|right-password)$' login
  flow "Logs in from the keyboard" 04-login-go.yaml
  flow "Rating a film: four buttons with their words, one hint, Undo, and a swipe" 04b-rate.yaml
fi
if flow "Chat opens" 05-chat.yaml; then
  keyboard "the message box" '^Hello from the device test$' chat-box
  keyboard "the send button" '^Send$' chat-send
  if flow "Sends a message; the menu has Cancel; report opens" 06-chat-send.yaml; then
    keyboard "the report's text box" '^Typed in the device test$' report-box
    flow "Sends the report" 07-report-send.yaml
    exactly "A double tap sends one report" "POST /safety/report" 1
  fi
fi
if flow "Feedback opens" 08-feedback.yaml; then
  keyboard "the feedback box" '^Feedback from the device test$' feedback-box
  keyboard "the feedback Send button" '^Send$' feedback-send
  flow "Sends feedback with the keyboard open" 09-feedback-send.yaml
  exactly "One feedback message arrives" "POST /feedback" 1
fi
if flow "Edit profile" 10-edit-profile.yaml; then
  keyboard "the line about you" '^Rain and Kumbalangi$' profile-box
  keyboard "Edit profile's Save button" '^Save$' profile-save
fi
if flow "Film search" 11-film-picker.yaml; then keyboard "the first film found" '^Drishyam' film-search; fi
if flow "Add a friend" 12-friends.yaml; then
  keyboard "the friend code box" '^NOTACODE$' friend-box
  keyboard "the Add button" '^Add$' friend-add
fi
if flow "Diary entry" 13-diary.yaml; then keyboard "the diary note" '^(A note from the device test|Note)$' diary-note; fi
flow "A film friend can be reported" 14-compare-report.yaml

# Android closes apps in the background to free memory: the sign-in must survive it.
adb logcat -c
adb shell input keyevent KEYCODE_HOME; sleep 2; adb shell am kill $PKG; sleep 2
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 10
now=$(texts)
if echo "$now" | grep -q "Explore\|Today"; then say "- Still signed in after Android closed the app: PASS"; else say "- Still signed in after Android closed the app: FAIL (on screen: $now)"; crashlog reopen; fi

# When Android reopens the app it also hands over the notification that opened it, all over again: that one must
# not open its page a second time.
shows() {  # pattern: waits up to about half a minute for it
  for _ in $(seq 1 10); do texts | grep -qE "$1" && return 0; sleep 1; done
  return 1
}
running() { [ -n "$(adb shell pidof $PKG | tr -d '\r')" ]; }
adb shell am force-stop $PKG; sleep 1
adb shell "am start -W -n $PKG/.MainActivity --es google.message_id device-check-1 --es title Meera --es message Hello --es body '{\"event\":\"new_message\",\"fromUserId\":\"u-friend\"}'" > /dev/null 2>&1
if shows "7pm show"; then
  say "- A tapped notification opens its chat: PASS"
  adb shell input keyevent KEYCODE_HOME; sleep 3
  for _ in 1 2 3 4 5; do adb shell am kill $PKG; sleep 2; running || break; done
  if running; then
    say "- Note: Android would not close the app, so an old notification wasn't checked"
  else
    # The way its icon opens it.
    adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -f 0x10200000 -n $PKG/.MainActivity > /dev/null 2>&1
    shows "Explore"; sleep 5; now=$(texts)
    if echo "$now" | grep -q "Explore" && ! echo "$now" | grep -q "7pm show"; then say "- An old notification doesn't open its chat again: PASS"; else say "- An old notification doesn't open its chat again: FAIL (on screen: $now)"; crashlog old-notification; fi
  fi
else
  say "- A tapped notification opens its chat: FAIL (on screen: $(texts))"; crashlog notification
fi

# The largest text size Android offers.
adb shell settings put system font_scale 2.0; adb shell am force-stop $PKG
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 8
adb exec-out screencap -p > "$OUT/screens/large-text-today.png"
if [ -n "$(adb shell pidof $PKG)" ]; then say "- Opens with the largest text size: PASS"; else say "- Opens with the largest text size: FAIL"; crashlog large-text; fi
link() {  # address inside the app, picture name: opens a link the way another app would
  adb shell am start -W -a android.intent.action.VIEW -d "twotickets:///$1" $PKG > /dev/null 2>&1; sleep 4
  adb exec-out screencap -p > "$OUT/screens/$2.png"
}
for screen in taste dating profile settings diary friends friend-challenge compare/u-friend chat/u-friend edit-profile; do
  link "$screen" "large-text-${screen%%/*}"
done
adb shell settings put system font_scale 1.0

# A link to a screen that doesn't exist says so, with a way back into the app.
adb shell am force-stop $PKG; link no-such-screen wrong-link; sleep 6
now=$(texts)
if echo "$now" | grep -q "find that page" && echo "$now" | grep -q "Open TwoTickets"; then say "- A wrong link says so: PASS"; else say "- A wrong link says so: FAIL (on screen: $now)"; crashlog wrong-link; fi

# 1,500 random taps and swipes inside the app.
adb logcat -c
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER --throttle 60 --pct-syskeys 0 --ignore-security-exceptions -s 7 1500 > "$OUT/monkey.txt" 2>&1
if grep -qE "CRASH|NOT RESPONDING" "$OUT/monkey.txt"; then say "- 1,500 random taps: FAIL ($(grep -m1 -E 'CRASH|NOT RESPONDING' "$OUT/monkey.txt" | cut -c1-160))"; crashlog monkey; else say "- 1,500 random taps: PASS"; fi
# A random swipe can leave Android's own quick settings open, over the app.
adb shell cmd statusbar collapse > /dev/null 2>&1
adb shell dumpsys meminfo $PKG 2>/dev/null | grep -m1 "TOTAL PSS" | sed 's/^ */- Memory: /' | cut -c1-80 | tee -a "$SUM"
exactly "The app reports no errors of its own" "POST /feedback/client-errors" 0
grep '"POST /feedback/client-errors"' "$OUT/requests.jsonl" | head -3 | cut -c1-400 | sed 's/^/    /' >> "$SUM"

# A message from Firebase, as Expo's push service sends them, must show up and open its chat when tapped. (Firebase's
# code runs only when called from outside the app, the kind that code shrinking can wrongly take out.)
shade() {  # pattern: taps the notification in the open notification list
  adb shell uiautomator dump /sdcard/shade.xml > /dev/null 2>&1
  local at; at=$(adb shell cat /sdcard/shade.xml 2>/dev/null | tr '>' '\n' | grep -m1 -E "text=\"$1" | grep -oE 'bounds="[^"]+"' | grep -oE '[0-9]+' | paste -sd' ' -)
  [ -n "$at" ] || return 1
  set -- $at; adb shell input tap $((($1 + $3) / 2)) $((($2 + $4) / 2))
}
adb logcat -c
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 6
adb shell input keyevent KEYCODE_HOME; sleep 3
adb shell "su 0 am broadcast -a com.google.android.c2dm.intent.RECEIVE -n $PKG/com.google.firebase.iid.FirebaseInstanceIdReceiver --es google.message_id device-check-push --es from 100000000001 --es title Meera --es message 'Popcorn at seven' --es channelId default --es body '{\"event\":\"new_message\",\"fromUserId\":\"u-friend\"}'" > "$OUT/push.txt" 2>&1
posted=""
for _ in $(seq 1 15); do adb shell dumpsys notification --noredact 2>/dev/null | tr -d '\r' | grep -q "Popcorn at seven" && { posted=yes; break; }; sleep 1; done
if [ -n "$posted" ]; then
  say "- A push message shows up as a notification: PASS"
  adb shell cmd statusbar expand-notifications; sleep 3
  adb exec-out screencap -p > "$OUT/screens/push-notification.png"
  if shade "Popcorn at seven" && shows "7pm show"; then say "- Tapping it opens the chat: PASS"; else say "- Tapping it opens the chat: FAIL (on screen: $(texts))"; crashlog push-tap; fi
  adb shell cmd statusbar collapse > /dev/null 2>&1
else
  say "- A push message shows up as a notification: FAIL ($(tail -1 "$OUT/push.txt" | tr -d '\r' | cut -c1-200))"; crashlog push
fi

# Quick updates: the app takes one made for its own phone code, never one made for other phone code, and drops one
# that crashes at start. Settings shows which one runs: "TwoTickets 1.6.8+" and the start of the update's ID.
version() {  # opens Settings and prints the version there
  maestro test --test-output-dir "$OUT/screens" "$E2E/maestro/18-version.yaml" > "$OUT/18-version.log" 2>&1
  texts | tr '|' '\n' | grep -oE '^TwoTickets [0-9]+\.[0-9]+\.[0-9]+(\+[0-9a-f]{8})?$' | head -1
}
restart() { adb shell am force-stop $PKG; sleep 1; adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; }
offer() {  # name: offers it, opens the app so that it downloads, then opens the app again
  echo "$1" > "$OUT/offer"
  restart; sleep 25; restart; sleep 10
}
id() { awk -v n="$1" '$1 == n { print $2 }' "$UPDATES/ids.txt"; }
if [ -n "$UPDATES" ]; then
  adb logcat -c
  own=$(version); say "- The app starts on its own code: $(echo "$own" | grep -qE '^TwoTickets [0-9.]+$' && echo PASS || echo FAIL) (${own:-no version on screen})"
  offer other-build; got=$(version)
  asked=$(grep -c 'offered other-build' "$OUT/updates.jsonl")
  if [ "$got" = "$own" ] && [ "$asked" -gt 0 ]; then say "- An update made for another build is never used: PASS (offered $asked times)"; else say "- An update made for another build is never used: FAIL (${got:-no version}, offered $asked times)"; fi
  offer good; got=$(version)
  if [ "$got" = "$own+$(id good)" ]; then say "- An update for this build is used from the next start: PASS ($got)"; else say "- An update for this build is used from the next start: FAIL (${got:-no version}, wanted $own+$(id good))"; fi
  adb exec-out screencap -p > "$OUT/screens/18-updated-settings.png"
  adb shell am start -W -a android.intent.action.VIEW -d "twotickets:///home" $PKG > /dev/null 2>&1
  if shows "Explore|Today"; then say "- Still signed in, on the update: PASS"; else say "- Still signed in, on the update: FAIL (on screen: $(texts))"; fi
  offer broken; rm -f "$OUT/offer"; sleep 10
  how="by itself"; got=""
  if running; then got=$(version); fi
  if [ -z "$got" ]; then how="at the next start"; adb exec-out screencap -p > "$OUT/screens/19-broken-update.png"; restart; sleep 10; got=$(version); fi
  broken=$(grep -c "downloaded /updates/broken.js" "$OUT/updates.jsonl")
  if [ "$broken" -gt 0 ] && echo "$got" | grep -qE '^TwoTickets [0-9.]+(\+[0-9a-f]{8})?$' && [ "$got" != "$own+$(id broken)" ]; then say "- An update that crashes at start is dropped, and the app opens again $how: PASS (runs $got)"; else say "- An update that crashes at start is dropped, and the app opens again: FAIL (${got:-no version}, downloaded $broken times)"; fi
  adb logcat -d -s dev.expo.updates:V > "$OUT/logcat-updates.txt" 2>/dev/null
  grep -oE '"message":"[^"]*(rror|falling back|launching|crash)[^"]*"' "$OUT/logcat-updates.txt" | awk '!seen[$0]++' | tail -12 | cut -c1-260 | sed 's/^/    | /' >> "$SUM"
  tail -4 "$OUT/updates.jsonl" | cut -c1-300 | sed 's/^/    | /' >> "$SUM"
  echo good > "$OUT/offer"
fi

# Google is the only way to join, so its window must never be a dead end. Here it can't sign anyone in (the test build
# isn't registered with Google, like a store build whose signing key is missing in Google Cloud): the app must go on to
# Google in the browser by itself, or on the next tap when the window was closed, and come back signed in. (Last, as
# Google's refusal is an error that the app reports.)
front() { adb shell dumpsys window 2>/dev/null | grep -m1 mCurrentFocus | tr -d '\r'; }
# Chrome's first-run and notification questions would cover the page.
adb shell "echo '_ --disable-fre --no-first-run --no-default-browser-check' > /data/local/tmp/chrome-command-line"
adb shell am set-debug-app --persistent com.android.chrome > /dev/null 2>&1
adb shell pm grant com.android.chrome android.permission.POST_NOTIFICATIONS > /dev/null 2>&1
adb logcat -c
if flow "Log-in asks Google" 15-google.yaml; then
  allow_notifications # the flow starts with a freshly installed app
  for _ in $(seq 1 20); do front | grep -q "$PKG" || break; sleep 1; done
  sleep 4; adb exec-out screencap -p > "$OUT/screens/15-google-window.png"
  how="by itself"
  for _ in $(seq 1 8); do
    now=$(texts)
    echo "$now" | grep -q "Asha from the device test" && break
    if echo "$now" | grep -q "Google closed before you were signed in"; then
      how="on the next tap"; adb exec-out screencap -p > "$OUT/screens/16-google-closed.png"
      flow "After Google's window closed, the button works again" 16-google-again.yaml; sleep 6
    elif front | grep -q chrome; then sleep 4
    else adb shell input keyevent KEYCODE_BACK; sleep 3; fi
  done
  adb exec-out screencap -p > "$OUT/screens/17-google-browser.png"
  if flow "Google opens in the browser $how, and comes back signed in" 17-google-browser.yaml; then :; else say "    in front: $(front)"; fi
  if texts | grep -q "web version"; then say "- Nothing sends people to the web version: FAIL"; else say "- Nothing sends people to the web version: PASS"; fi
fi
grep "^not canned" "$OUT/fake-api.log" | sort | uniq -c | sort -rn | head -20 > "$OUT/not-canned.txt"
exit 0
