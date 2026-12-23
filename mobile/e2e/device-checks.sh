#!/usr/bin/env bash
# Runs on an Android emulator in CI (.github/workflows/twotickets-device-check.yml): installs the real app, built
# to talk to the stand-in server (fake-api.mjs), goes through the screens people type on, and checks that the
# keyboard never covers what they need next. Also: cold start, reopening after Android closed the app, dark and
# large text, a stress test, crashes, and Google's sign-in window closing. Writes summary.md; a line with FAIL fails
# the run.
#
#   bash e2e/device-checks.sh app.apk results-folder
set -u
APK="$1"; OUT="$2"; PKG=app.ariyoo.twotickets
E2E="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT/screens"
SUM="$OUT/summary.md"; : > "$SUM"
say() { echo "$*" | tee -a "$SUM"; }
export PATH="$PATH:$HOME/.maestro/bin"
export MAESTRO_CLI_NO_ANALYTICS=1

node "$E2E/fake-api.mjs" 4010 "$OUT" > "$OUT/fake-api.log" 2>&1 &
API_PID=$!
trap 'kill $API_PID 2>/dev/null' EXIT

say "## TwoTickets on Android $(adb shell getprop ro.build.version.release | tr -d '\r') ($(adb shell wm size | tr -d '\r' | sed 's/.*: //'))"
# The emulator's own home app sometimes freezes on a slow machine; hide its pop-up (crashes still show in logcat).
adb shell settings put global hide_error_dialogs 1
adb shell settings put secure show_ime_with_hard_keyboard 1
sleep 15
adb logcat -c
if adb install -r "$APK" > "$OUT/install.txt" 2>&1; then say "- Installs: PASS"; else say "- Installs: FAIL ($(tail -1 "$OUT/install.txt"))"; exit 0; fi

texts() {  # what is on screen now, for the log when a step fails
  adb shell uiautomator dump /sdcard/now.xml > /dev/null 2>&1
  adb shell cat /sdcard/now.xml 2>/dev/null | grep -oE '(text|content-desc)="[^"]+"' | sed -E 's/^[a-z-]+="(.*)"$/\1/' | head -60 | paste -sd'|' -
}
crashlog() {  # name: a crash or JavaScript error since the last look
  adb logcat -d > "$OUT/logcat-$1.txt" 2>/dev/null
  grep -A12 -E "FATAL EXCEPTION|ReactNativeJS.*(Error|Exception)" "$OUT/logcat-$1.txt" | head -30 | sed 's/^/    | /' >> "$SUM"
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
  flow "Continue works with the keyboard open" 02-signup-continue.yaml
fi
if flow "Tester log-in page" 03-login.yaml; then
  keyboard "the password box" '^(Password|•+|right-password)$' login
  flow "Logs in from the keyboard" 04-login-go.yaml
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
adb shell dumpsys meminfo $PKG 2>/dev/null | grep -m1 "TOTAL PSS" | sed 's/^ */- Memory: /' | cut -c1-80 | tee -a "$SUM"
exactly "The app reports no errors of its own" "POST /feedback/client-errors" 0
grep '"POST /feedback/client-errors"' "$OUT/requests.jsonl" | head -3 | cut -c1-400 | sed 's/^/    /' >> "$SUM"

# Google's window closes without signing anyone in: on some phones even after an account was picked. The app must say
# so and lead to the web version, because Google is the only way to join. (Last, as Google's answer to a test build may
# be an error that the app reports.)
google_window() { ! adb shell dumpsys window 2>/dev/null | grep -m1 mCurrentFocus | grep -q "$PKG"; }
adb logcat -c
if flow "Log-in asks Google" 15-google.yaml; then
  for _ in $(seq 1 20); do google_window && break; sleep 1; done
  sleep 4; adb exec-out screencap -p > "$OUT/screens/15-google-window.png"
  if google_window; then opened="its window opened"; else opened="no window of its own"; fi
  # Back closes Google's window (it can take more than one), or its message over the app when it can't open one.
  for _ in $(seq 1 6); do texts | grep -q "Open the web version" && break; adb shell input keyevent KEYCODE_BACK; sleep 3; done
  now=$(texts); adb exec-out screencap -p > "$OUT/screens/16-google-closed.png"
  if echo "$now" | grep -q "[Uu]se the web version" && echo "$now" | grep -q "Open the web version"; then say "- Google closed without signing in ($opened): the app says so and offers the web version: PASS"; else say "- Google closed without signing in ($opened): the app says so and offers the web version: FAIL (on screen: $now)"; crashlog google; fi
fi
grep "^not canned" "$OUT/fake-api.log" | sort | uniq -c | sort -rn | head -20 > "$OUT/not-canned.txt"
exit 0
