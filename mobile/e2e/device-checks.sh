#!/usr/bin/env bash
# Runs on an Android emulator in CI (.github/workflows/twotickets-device-check.yml): installs the real app, built
# to talk to the stand-in server (fake-api.mjs), goes through the screens people type on, and checks that the
# keyboard never covers what they need next. Also: cold start, reopening after Android closed the app, dark and
# large text, the People tab, the Top 10 game (top_ten.py), a stress test, crashes, Google sign-in going on in the
# browser when its own window can't, and a server that sleeps. Writes summary.md; a line with FAIL fails the run.
#
# Last: a push message from Firebase, and quick updates (make-updates.mjs) from a stand-in for Expo's update server.
#
#   bash e2e/device-checks.sh app.apk results-folder [updates-folder]
#   ONLY="2.0:dating 1.0:dating" bash e2e/device-checks.sh app.apk results-folder   (only these pages, at this text size)
#   ONLY=swipes bash e2e/device-checks.sh app.apk results-folder   (only how the film's card takes a finger, many times)
#   ONLY=reopens bash e2e/device-checks.sh app.apk results-folder   (only opening the app after Android closed it, many times)
#   ONLY=new-version bash e2e/device-checks.sh app.apk results-folder updates-folder   (only the line "A new version is ready")
#   ONLY=film-search bash e2e/device-checks.sh app.apk results-folder   (only the film search and the keyboard)
#   ONLY=film-lists bash e2e/device-checks.sh app.apk results-folder   (only the film lists, which are switched off everywhere else)
#   ONLY=text-size bash e2e/device-checks.sh app.apk results-folder   (only the size of text and display changed while the app is open, many times)
#   ONLY=text-size:300 bash e2e/device-checks.sh app.apk results-folder   (only the size of the text, that many times)
#   ONLY=update OLD_APK=older.apk bash e2e/device-checks.sh app.apk results-folder   (only this app installed over an older one in use)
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
LIVE_PID=""

# React Native itself can end inside the app: the screen goes blank and stays blank, and Android doesn't count that as a
# crash. This message in its log is the only sign, so it is looked for from start to end. (One update breaks on purpose.)
( while :; do adb wait-for-device; adb logcat -v time -T 1 -e handleHostException; sleep 1; done > "$OUT/went-blank.txt" 2> /dev/null ) & BLANK_PID=$!
finish() {
  local blank; blank=$(grep -aoE 'handleHostException\(message = ".*"\)' "$OUT/went-blank.txt" 2>/dev/null | grep -v "broken on purpose" | sed -E 's/^handleHostException\(message = "(.*)"\)$/\1/' | sort | uniq -c | sed -E 's/^ *([0-9]+) (.*)$/\1 x \2/' | paste -sd';' -)
  if [ -z "$blank" ]; then say "- The app never went blank (React Native ended inside it): PASS"; else say "- The app went blank (React Native ended inside it): FAIL ($blank)"; fi
  pkill -P "$BLANK_PID" 2>/dev/null; kill "$BLANK_PID" "$API_PID" $LIVE_PID 2>/dev/null
}
trap finish EXIT

# The emulator says nothing when it dies: let Linux keep how it ended (emulator_crash.py reads it).
for emulator in $(pgrep -f qemu-system); do
  sudo sysctl -qw kernel.core_pattern=/tmp/emulator-core.%s.%p fs.suid_dumpable=1
  sudo prlimit --pid "$emulator" --core=unlimited
  echo 0x01 | sudo tee "/proc/$emulator/coredump_filter" > /dev/null
done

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

screen() {  # name: Android's list of what is on screen now. It can't make one while a page keeps moving; then nothing, never the list from before
  local i; for i in 1 2 3; do
    if adb shell uiautomator dump "/sdcard/$1.xml" 2>&1 | grep -q 'dumped to'; then adb shell cat "/sdcard/$1.xml"; return; fi
    sleep 1
  done
  return 1
}
texts() {  # what is on screen now, for the log when a step fails
  screen now | grep -oE '(text|content-desc)="[^"]+"' | sed -E 's/^[a-z-]+="(.*)"$/\1/' | head -60 | paste -sd'|' -
}
phone_here() {  # what it was doing: the virtual phone itself can switch off; "adb logcat" then waits for it until the run's time is up
  [ "$(timeout 20 adb get-state 2>/dev/null | tr -d '\r')" = device ] && return
  say "- The virtual phone switched itself off${1:+ while $1}, so nothing after this was checked. Run it again: FAIL"
  # Why: a crash of the emulator itself, a test machine that ran out of memory, or Android switching itself off.
  sudo dmesg 2>/dev/null | grep -iE "segfault|traps:|general protection|out of memory|killed process|sig=" | tail -4 | cut -c1-240 | sed 's/^/    | /' | tee -a "$SUM"
  free -m 2>/dev/null | sed -n 2p | sed 's/^/    | /' | tee -a "$SUM"
  sleep 20; sudo chmod a+r /tmp/emulator-core.* 2>/dev/null
  python3 "$E2E/emulator_crash.py" 2>&1 | sed 's/^/    | /' | tee -a "$SUM"
  sudo rm -f /tmp/emulator-core.*
  echo "Android's last words:"; tail -40 "$OUT/live.txt" 2>/dev/null | cut -c1-200
  exit 1
}
crashlog() {  # name: a crash or JavaScript error since the last look
  phone_here
  adb logcat -d > "$OUT/logcat-$1.txt" 2>/dev/null
  grep -A12 -E "FATAL EXCEPTION|ReactNativeJS.*(Error|Exception)" "$OUT/logcat-$1.txt" | grep -v "could not register this phone" | head -30 | cut -c1-300 | sed 's/^/    | /' >> "$SUM"
  grep -A24 -E "Fatal signal" "$OUT/logcat-$1.txt" | grep -E "Fatal signal|>>> |#0[0-5] pc" | cut -c1-220 | head -8 | sed 's/^/    | /' >> "$SUM"
  adb logcat -d -b events 2>/dev/null | grep -F "$PKG" | cut -c1-220 | tail -12 | sed 's/^/    | /' >> "$SUM"
  adb logcat -b main,system,crash,events -c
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
about_keyboard() {  # is it up, and how much of each window of the app Android takes away for it
  adb shell dumpsys input_method | tr -d '\r' | grep -oE 'mInputShown=[a-z]+' | sort -u | paste -sd' ' -
  adb shell dumpsys window windows | tr -d '\r' | awk -v p="$PKG" '/^  Window #/ {mine = index($0, p); if (mine) print "      " $0} mine && /[iI]nsets|mFrame=|frame=/ {print "        " $0}' | cut -c1-260 >> "$OUT/keyboard-windows.txt"
}
link() {  # address inside the app, picture name: opens a link the way another app would
  adb shell am start -W -a android.intent.action.VIEW -d "twotickets:///$1" $PKG > /dev/null 2>&1; sleep 4
  adb exec-out screencap -p > "$OUT/screens/$2.png"
}
live() {  # Android's own log from now on, kept on the test machine: what it said last is lost with the phone
  [ -n "$LIVE_PID" ] && kill "$LIVE_PID" 2>/dev/null
  adb logcat -v time > "$OUT/live.txt" 2>/dev/null &
  LIVE_PID=$!
}
shows() {  # pattern: waits up to about half a minute for it
  for _ in $(seq 1 10); do texts | grep -qE "$1" && return 0; sleep 1; done
  return 1
}
running() { [ -n "$(adb shell pidof $PKG | tr -d '\r')" ]; }
closed_by_android() {  # with the app off the screen: no if Android would not close it
  for _ in 1 2 3 4 5; do adb shell am kill $PKG; sleep 2; running || return 0; done
  say "- Note: Android would not close the app, so this wasn't checked: $1"; return 1
}
notification() {  # its number: opens the app the way a tap on a message from Meera does
  adb shell "am start -W -n $PKG/.MainActivity --es google.message_id device-check-$1 --es title Meera --es message Hello --es body '{\"event\":\"new_message\",\"fromUserId\":\"u-friend\"}'" > /dev/null 2>&1
}
icon() {  # opens the app the way its icon does, and says what Android answered
  adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -f 0x10200000 -n $PKG/.MainActivity 2>&1 | tr -d '\r' | paste -sd' ' -
}
sent() { grep -c "\"call\":\"$1\"" "$OUT/requests.jsonl" 2>/dev/null; }
exactly() {  # what, call, how many
  local n; n=$(sent "$2")
  if [ "$n" = "$3" ]; then say "- $1: PASS"; else say "- $1: FAIL (the server got $n, wanted $3)"; fi
}

# A finger on the film's card, point by point. "input swipe", which Maestro uses as well, can't stand in for one on
# Android 14: it waits for the app after every step, and on a busy phone it lifts the finger far from where it last was.
where() {  # label (regex): the middle of the first thing on screen that has it, as "x y"; with "start", just inside its left edge
  screen now > "$OUT/now.xml"
  python3 - "$OUT/now.xml" "$1" "${2:-}" <<'PY'
import re, sys, xml.etree.ElementTree as ET
try:
    nodes = list(ET.parse(sys.argv[1]).iter('node'))
except ET.ParseError:
    nodes = []
for node in nodes:
    if any(re.search(sys.argv[2], node.get(name) or '') for name in ('text', 'content-desc')):
        left, top, right, bottom = map(int, re.findall(r'\d+', node.get('bounds')))
        print(left + 28 if sys.argv[3] == 'start' else (left + right) // 2, (top + bottom) // 2)
        break
PY
}
CARD=1080  # a height on the poster (of 2400)
# Android 9 has no "input motionevent": there the finger comes through the virtual phone's own touch screen.
POINTS=yes; [ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" -ge 30 ] || adb shell input 2>&1 | grep -q motionevent || POINTS=no
finger() {  # each place (x) it passes: down at the first, lifted at the last
  local x
  if [ $POINTS = no ]; then
    for x in "$@"; do adb emu event mouse "$x" $CARD 0 1 >> "$OUT/finger.txt" 2>&1; done
    adb emu event mouse "$x" $CARD 0 0 >> "$OUT/finger.txt" 2>&1; return
  fi
  local way="input motionevent DOWN $1 $CARD"; shift
  for x in "$@"; do way="$way; input motionevent MOVE $x $CARD"; done
  adb shell "$way; input motionevent UP $x $CARD"
}
IN_ONE_PIECE="324 1026"; STEP_BY_STEP="324 340 420 520 620 720 820 920 1026"
last_touches() {  # what the phone sent the app last: action and place, the newest ten
  adb shell dumpsys input 2>/dev/null | sed -n '/RecentQueue/,/PendingEvent/p' | grep 'MotionEvent' |
    sed -E -e 's/.*eventTime=([0-9]+).*action=([A-Z_]+).*pointers=\[[0-9]+: \(([0-9.]+), ([0-9.]+)\).*/\2 \3 at \1/' \
      -e 's/.*action=([0-9]+),.*pointers=\[[0-9]+: \(([0-9.]+), ([0-9.]+)\).*age=([0-9.]+)ms.*/\1 \2 \4 ago/' | paste -sd'|' - | cut -c1-900
}
liked() { sent 'POST /movies/[0-9]*/rate","body":{"reaction":"love'; }
swipe_counts() {  # what it is, how: the film's card must take it as "Liked it"
  local before; before=$(liked)
  $2; sleep 1.5
  if [ "$(liked)" = $((before + 1)) ]; then say "- $1: PASS"; else
    say "- $1: FAIL"; say "    the phone sent: $(last_touches)"; adb exec-out screencap -p > "$OUT/screens/FAILED-swipe.png"; return 1
  fi
}

version() {  # opens Settings and prints the version there
  maestro test --test-output-dir "$OUT/screens" "$E2E/maestro/19-version.yaml" > "$OUT/19-version.log" 2>&1
  texts | tr '|' '\n' | grep -oE '^TwoTickets [0-9]+\.[0-9]+\.[0-9]+(\+[0-9a-f]{8})?$' | head -1
}
restart() { adb shell am force-stop $PKG; sleep 1; adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; }
id() { awk -v n="$1" '$1 == n { print $2 }' "$UPDATES/ids.txt"; }

# "A new version is ready. Restart" (components/NewVersionLine.tsx), with quick updates (make-updates.mjs) from the
# stand-in for Expo's update server. Somebody is signed in.
LINE='^A new version is ready\. Restart$'
line() {  # 0: it shows, 1: it doesn't, 2: the screen could not be read
  local now; now=$(texts); [ -n "$now" ] || return 2
  tr '|' '\n' <<< "$now" | grep -qE "$LINE"
}
no_line() {  # seconds: it doesn't show in all that time, and the screen was really read
  local until=$((SECONDS + $1)) seen read=no
  while :; do
    line; seen=$?; [ $seen = 0 ] && return 1; [ $seen = 1 ] && read=yes
    [ $SECONDS -lt $until ] || break; sleep 1
  done
  [ $read = yes ]
}
line_within() {  # seconds
  local until=$((SECONDS + $1))
  while [ $SECONDS -lt $until ]; do line && return 0; sleep 1; done
  return 1
}
tap_line() {  # name of the pictures of the moments after the tap
  local i at; for i in 1 2 3; do at=$(where "$LINE"); [ -n "$at" ] && break; sleep 2; done
  if [ -n "$at" ]; then adb shell input tap $at; else say "    the check could not find where to tap the line"; fi
  for i in 1 2 3 4 5 6; do adb exec-out screencap -p > "$OUT/screens/$1-$i.png"; done
}
look_like() {  # width x height of the screen, density, size of the text
  adb shell wm size "$1"; adb shell wm density "$2"; adb shell settings put system font_scale "$3"; sleep 2
}
asked() { grep -c "asked, offered $1\"" "$OUT/updates.jsonl"; }
runs() {  # what, offer: Settings must show that one
  local got; got=$(version)
  if echo "$got" | grep -qE "^TwoTickets [0-9.]+\+$(id "$2")$"; then say "- $1: PASS ($got)"; else say "- $1: FAIL (${got:-no version}, wanted +$(id "$2"))"; fi
}
never_offered() {  # Today is open, and an update for another build has been offered to the phone
  local hidden=no; no_line 30 && hidden=yes
  if [ $hidden = yes ] && [ "$(asked other-build)" -gt 0 ]; then say "- A version for another build is not offered to anybody: PASS (the server offered it $(asked other-build) times)"; else say "- A version for another build is not offered to anybody: FAIL (hidden: $hidden, the server offered it $(asked other-build) times)"; fi
}
new_version() {
  # The Top 10 page: before the start, and finished, in either look (Tickets has no "OF 2026").
  local before tapped here TOP10='Choose your films|OF 2026|First name for the card'
  # Made for a build with other phone code. In the whole check the app has newer ones by now, so there it is looked at sooner.
  if [ -n "${ONLY:-}" ]; then echo other-build > "$OUT/offer"; restart; never_offered; fi

  # The app was opened by a link (Top 10: from closed, only shared pages open, everything else is Today). After the restart
  # it must be on Today, not on the link's page once more.
  echo better > "$OUT/offer"
  adb shell am force-stop $PKG; sleep 1; link top10 23-opened-by-link
  if shows "$TOP10"; then say "- The link opened its page: PASS"; else say "- The link opened its page: FAIL (on screen: $(texts))"; fi
  link home 23-today
  if line_within 90; then say "- A new version that has arrived is offered on Today: PASS"; else
    say "- A new version that has arrived is offered on Today: FAIL (on screen: $(texts))"; crashlog new-version; rm -f "$OUT/offer"; return; fi
  adb exec-out screencap -p > "$OUT/screens/23-new-version.png"
  tapped=$SECONDS; tap_line 24-restarting
  if shows "Explore"; then here=$(texts); fi
  if [ -n "${here:-}" ] && ! echo "$here" | grep -qE "$TOP10"; then say "- Restart opens Today, still signed in, and not the old link again: PASS (within $((SECONDS - tapped)) s)"; else say "- Restart opens Today, still signed in, and not the old link again: FAIL (on screen: $(texts))"; crashlog restart; fi
  if ! no_line 2; then say "- The line is gone after the restart: FAIL"; else say "- The line is gone after the restart: PASS"; fi
  runs "One tap on Restart, and the new version runs" better

  # Left open: it looks again when it comes back to the front, but not more than once an hour.
  echo later > "$OUT/offer"; link home 25-left-open
  adb root > /dev/null 2>&1; sleep 3; adb wait-for-device
  before=$(asked later); adb shell input keyevent KEYCODE_HOME; sleep 3; icon > /dev/null; sleep 10
  if [ "$(asked later)" = "$before" ]; then say "- Back after a moment, the app does not ask for a new version: PASS"; else say "- Back after a moment, the app does not ask for a new version: FAIL (asked $(($(asked later) - before)) times)"; fi
  adb shell settings put global auto_time 0; adb shell input keyevent KEYCODE_HOME; sleep 2
  adb shell date -u "@$(($(date +%s) + 7200))" > /dev/null 2>&1; sleep 2; icon > /dev/null
  if line_within 60; then say "- Back after two hours, it finds the new version without being closed: PASS"; else say "- Back after two hours, it finds the new version without being closed: FAIL (asked $(($(asked later) - before)) times; the phone's clock: $(adb shell date | tr -d '\r'); on screen: $(texts))"; fi
  adb shell date -u "@$(date +%s)" > /dev/null 2>&1; adb shell settings put global auto_time 1
  line && tap_line 25-restarting; sleep 8
  runs "... and one tap runs that one" later

  # A version that breaks at its start, after a tap on Restart. On a small phone with larger text, for the picture.
  echo broken-too > "$OUT/offer"; look_like 720x1280 320 1.3; link home 26-small-before; restart
  if line_within 90; then
    adb exec-out screencap -p > "$OUT/screens/26-new-version-small.png"
    tap_line 26-restarting; sleep 12
    say "    12 seconds after restarting into a version that breaks: the app runs: $(running && echo yes || echo no); on screen: $(texts | cut -c1-160)"
    adb exec-out screencap -p > "$OUT/screens/26-after-the-break.png"
  else say "- The next new version is offered too: FAIL (on screen: $(texts))"; fi
  adb shell wm size reset; adb shell wm density reset; adb shell settings put system font_scale 1.0
  here=0
  while [ $here -lt 3 ]; do here=$((here + 1)); restart; sleep 12; shows "Explore" && break; done
  if shows "Explore"; then say "- A version that breaks at its start is dropped, and the app opens again: PASS (opened $here time(s))"; else say "- A version that breaks at its start is dropped, and the app opens again: FAIL (on screen: $(texts))"; crashlog broken-restart; fi
  runs "... with the version from before" later
  before=$(asked broken-too); restart
  if ! no_line 40; then say "- The broken version is not offered again: FAIL"; adb exec-out screencap -p > "$OUT/screens/26-offered-again.png"; elif [ "$(asked broken-too)" -gt "$before" ]; then say "- The broken version is not offered again: PASS (the server offered it $(($(asked broken-too) - before)) more times)"; else say "- The broken version is not offered again: FAIL (the app did not ask)"; fi

  # Before signing in: a freshly installed app gets it on its first page.
  adb shell pm clear $PKG > /dev/null 2>&1; allow_notifications; echo last > "$OUT/offer"; look_like 720x1280 320 1.3; restart
  if line_within 90; then say "- Somebody who is not signed in gets the new version on the first page: PASS"; adb exec-out screencap -p > "$OUT/screens/27-new-version-welcome-small.png"; else say "- Somebody who is not signed in gets the new version on the first page: FAIL (on screen: $(texts))"; fi
  adb shell wm size reset; adb shell wm density reset; adb shell settings put system font_scale 1.0; sleep 4
  if line_within 90; then
    adb exec-out screencap -p > "$OUT/screens/27-new-version-welcome.png"
    tap_line 27-restarting; sleep 8
    if shows "Trouble signing in" && no_line 2; then say "- ... and one tap opens that page again, without the line: PASS"; else say "- ... and one tap opens that page again, without the line: FAIL (on screen: $(texts))"; fi
  fi
  rm -f "$OUT/offer"
}

plain() {  # picture: a page of one colour makes a small file. Once the page was there and only the screen reader could not see it.
  if [ "$(wc -c < "$1")" -lt 60000 ]; then echo "the picture is plain"; else echo "the picture shows a page"; fi
}
# Text or display size changed in the phone's settings: Android then builds the app's window again while its code goes on,
# and the app starts at its first page, which sends people on to Today (lib/newestWindow.tsx). Somebody is signed in.
text_size() {  # how often each kind; without a number, all of them
  local how i times empty tried=0 big before early seen kinds=("text in front" "text and display in front" "text while away" "screen, display and text at once" "display, then text at once, eight times")
  [ -n "${1:-}" ] && kinds=("text in front")
  adb logcat -G 16M
  # The last two are more than a person can: that is when Android closes a window that React Native has not started yet,
  # and a page once stayed empty for good. That moment comes by chance, so it is counted: without it, a pass says little.
  for how in "${kinds[@]}"; do
    empty=0; early=0; big=no; times="${1:-10}"; case "$how" in screen*) times=45 ;; display*) times=40 ;; esac
    for i in $(seq 1 "$times"); do
      tried=$((tried + 1)); adb logcat -c; before=$SECONDS; [ $big = no ] && big=yes || big=no
      case "$how" in
        "text and display in front") if [ $big = yes ]; then adb shell wm density 360; else adb shell wm density reset; fi ;;
        "text while away") adb shell input keyevent KEYCODE_HOME; sleep 2 ;;
        screen*) if [ $big = yes ]; then adb shell wm size 720x1280; adb shell wm density 320; else adb shell wm size reset; adb shell wm density reset; fi ;;
      esac
      case "$how" in
        display*) adb shell 'for n in 1 2 3 4; do wm density 360; sleep 0.0$((RANDOM % 10)); settings put system font_scale 1.3; sleep 0.$((5 + RANDOM % 5)); wm density reset; sleep 0.0$((RANDOM % 10)); settings put system font_scale 1.0; sleep 0.$((5 + RANDOM % 5)); done' ;;
        *) adb shell settings put system font_scale $([ $big = yes ] && echo 1.3 || echo 1.0) ;;
      esac
      [ "$how" = "text while away" ] && { sleep 2; icon > /dev/null; }
      sleep 2; shows "Explore"; seen=$?; before=$((SECONDS - before))
      adb logcat -d | grep -q "Trying to stop surface that hasn't started yet" && early=$((early + 1))
      [ $seen = 0 ] && [ $early = 10 ] && { times=$i; break; }
      [ $seen = 0 ] && continue
      empty=$((empty + 1)); adb exec-out screencap -p > "$OUT/screens/text-size-$tried.png"; adb logcat -d > "$OUT/logcat-text-size-$tried.txt"
      say "    $how, change $i: not on Today after $before s (the app runs: $(running && echo yes || echo no); on screen: $(texts | cut -c1-160); $(plain "$OUT/screens/text-size-$tried.png"))"
      if [ $empty = 1 ]; then  # what the app is busy with, and what a person could do about it
        adb root > /dev/null 2>&1; sleep 2; adb wait-for-device
        adb shell "debuggerd -b \$(pidof $PKG)" > "$OUT/threads-$tried.txt" 2>&1; adb shell "debuggerd -j \$(pidof $PKG)" > "$OUT/threads-java-$tried.txt" 2>&1
        adb shell input tap 540 1000; sleep 3; if texts | grep -q "Explore"; then say "      a touch helps"; else
          adb shell input keyevent KEYCODE_HOME; sleep 2; icon > /dev/null; sleep 4; if shows "Explore"; then say "      leaving the app and coming back helps"; else say "      neither a touch nor leaving the app and coming back helps"; fi; fi
      fi
      # Seen often enough: the next ones only cost time.
      [ $empty = 5 ] && { times=$i; break; }
      [ -n "${1:-}" ] && { restart; shows "Explore"; }
    done
    adb shell wm size reset; adb shell wm density reset; adb shell settings put system font_scale 1.0; sleep 2
    if [ $empty = 0 ]; then say "- Today is there again each time, $how: PASS ($times of $times; a window closed before it had started: $early times)"; else say "- Today is there again each time, $how: FAIL (empty $empty of $times times; a window closed before it had started: $early times)"; restart; shows "Explore"; fi
  done
}

# The version people have, with somebody signed in and in the middle of today's films; then this one over it, as Play does.
if [ "${ONLY:-}" = update ]; then
  adb uninstall $PKG > /dev/null 2>&1
  if adb install "${OLD_APK:-}" > "$OUT/install-old.txt" 2>&1; then say "- The older version installs: PASS"; else say "- The older version installs: FAIL ($(tail -1 "$OUT/install-old.txt"))"; exit 0; fi
  allow_notifications
  flow "Older version: tester log-in page" 03-login-older.yaml && flow "Older version: logs in" 04-login-go.yaml &&
    swipe_counts "Older version: a film is rated" "finger $STEP_BY_STEP"
  adb shell input keyevent KEYCODE_HOME; sleep 2
  adb logcat -c
  if adb install -r "$APK" > "$OUT/install.txt" 2>&1; then say "- This version installs over it: PASS"; else say "- This version installs over it: FAIL ($(tail -1 "$OUT/install.txt"))"; exit 0; fi
  if flow "After the update: still signed in, with today's films" 22-after-update.yaml; then
    swipe_counts "After the update: the next film is rated" "finger $STEP_BY_STEP"
  fi
  adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1
  if shows "Explore"; then say "- Still signed in when it is opened again: PASS"; else say "- Still signed in when it is opened again: FAIL (on screen: $(texts))"; fi
  if adb logcat -d | grep -qE "FATAL EXCEPTION|Fatal signal"; then say "- No crash after the update: FAIL"; crashlog update; else say "- No crash after the update: PASS"; fi
  exactly "The app reports no errors of its own" "POST /feedback/client-errors" 0
  exit 0
fi

times=""
for i in 1 2 3; do
  adb shell am force-stop $PKG; sleep 2
  t=$(adb shell am start -W -n $PKG/.MainActivity 2>/dev/null | tr -d '\r' | awk -F': ' '/TotalTime/ {print $2}')
  times="$times ${t:-?}"; sleep 5
done
say "- Opens in (ms, three times):$times"

flow "Welcome screen: one button for new and returning people" 01-welcome.yaml
if flow "Tester log-in page" 03-login.yaml; then
  keyboard "the password box" '^(Password|•+|right-password)$' login
  flow "Logs in from the keyboard" 04-login-go.yaml
  if [ -z "${ONLY:-}" ] && flow "Rating a film: four buttons with their words, one hint, and Undo" 04b-rate.yaml; then
    # Each one right after Undo, while the phone is still busy with it.
    swipe_counts "A quick flick, its way in one piece, counts" "finger $IN_ONE_PIECE" && undo=$(where '^Undo ')
    [ -n "${undo:-}" ] && adb shell input tap $undo; sleep 0.4
    swipe_counts "A slower swipe right after Undo counts" "finger $STEP_BY_STEP"
    [ -n "${undo:-}" ] && adb shell input tap $undo; sleep 1
  fi
fi
# Film lists: switched off on the real server and here, so they are switched on just for this.
film_lists() {
  curl -s "http://localhost:4010/film-lists?on=1"
  restart; shows "Today"; sleep 2
  flow "A film list is made, put in order, saved, and shared as a picture" 24-film-lists.yaml || crashlog film-lists
  exactly "One list arrives" "POST /lists" 1
  adb shell am force-stop $PKG; sleep 1
  adb shell "am start -W -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d 'https://ariyoo.app/twotickets/list/?code=NMLA2222' $PKG" > "$OUT/list-link.txt" 2>&1
  if shows "By Meera · 4 films" && texts | grep -q "Report this list"; then say "- A shared link to a film list opens it: PASS"; else say "- A shared link to a film list opens it: FAIL (on screen: $(texts))"; crashlog list-link; fi
  adb exec-out screencap -p > "$OUT/screens/24-list-link.png"
  adb shell settings put system font_scale 2.0; restart; shows "Today"; sleep 3
  local screen
  for screen in dating film-list "list?code=NMLA2222"; do link "$screen" "24-large-text-${screen%%\?*}"; phone_here "opening $screen with the largest text size"; done
  adb shell settings put system font_scale 1.0
  if running; then say "- Film lists with the largest text size: PASS"; else say "- Film lists with the largest text size: FAIL"; crashlog film-lists-large; fi
  curl -s "http://localhost:4010/film-lists?on=0"; restart
}

# A quick look at a few pages alone (the workflow's "only"), for example "2.0:dating swipe 1.0:top10": the text size and
# the page's address, one after the other; "swipe" moves the page up. The app starts afresh when the size changes.
if [ -n "${ONLY:-}" ]; then
  size=""; n=0; live
  for step in $ONLY; do
    n=$((n + 1))
    if [ "$step" = swipes ]; then
      # Twelve times each, right after Undo; of a lost one, what the phone sent.
      finger $STEP_BY_STEP; sleep 2; undo=$(where '^Undo '); say "    Undo is at ${undo:-(not on screen)}"
      for how in "adb shell input swipe 324 $CARD 1026 $CARD 100" "adb shell input swipe 324 $CARD 1026 $CARD 400" "finger $IN_ONE_PIECE" "finger $STEP_BY_STEP"; do
        counted=0
        for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
          adb shell input tap $undo; sleep 0.4
          before=$(liked); $how; sleep 1
          if [ "$(liked)" -gt "$before" ]; then counted=$((counted + 1)); else say "    lost: $(last_touches)"; finger $STEP_BY_STEP; sleep 1; fi
        done
        say "    $how: $counted of 12 counted"
      done
    elif [ "$step" = reopens ]; then
      # Twenty times: a message's notification opens the chat, the app goes to the background, Android closes it, and its
      # icon opens it again. Of a failed one, what Android says about it.
      opened=0; tried=0; chats=0
      for i in $(seq 1 20); do
        adb shell am force-stop $PKG; sleep 1; adb logcat -b main,system,crash,events -c
        notification "$n-$i"
        if shows "7pm show"; then chats=$((chats + 1)); else say "    $i: the chat did not open (on screen: $(texts))"; crashlog "chat-$n-$i"; continue; fi
        adb shell input keyevent KEYCODE_HOME; sleep 3
        closed_by_android "opening it again, number $i" || continue
        tried=$((tried + 1)); answer=$(icon)
        if shows "Explore" && sleep 5 && texts | grep -q "Explore"; then opened=$((opened + 1)); else
          say "    $i: not open (on screen: $(texts))"; say "    Android answered: $answer"; crashlog "reopen-$n-$i"
        fi
      done
      say "    The notification opened its chat: $chats of 20; the icon opened the app again: $opened of $tried"
      [ "$opened" = "$tried" ] && [ "$chats" = 20 ] || { say "- Step $n, $step: FAIL"; continue; }
    elif [ "$step" = film-search ]; then
      # The window of the film search over Edit profile: with no keyboard yet, and while something is being typed there.
      # Its "Cancel" has to be above the keyboard both times (on Android 10 and older it wasn't, the second time).
      for typing in no yes; do
        # From closed, the app always opens on Today: the page itself is opened after that.
        adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; shows "Today"; sleep 3
        link edit-profile "film-search-$typing-page"
        shows "One line about you|Rain and Kumbalangi" || { say "- Keyboard, Cancel in the film search (typing before: $typing): UNKNOWN (Edit profile didn't open)"; continue; }
        [ $typing = yes ] && { adb shell input tap $(where '^(One line about you and films|Rain and Kumbalangi)'); sleep 3; }
        # The slot has to be clear of "Save", which stays at the bottom and moves up with the keyboard.
        slot=""; lowest=1900; [ $typing = yes ] && lowest=1150
        for _ in 1 2 3 4 5; do
          slot=$(where '^Add a film you love'); [ "${slot#* }" -gt 300 ] 2>/dev/null && [ "${slot#* }" -lt $lowest ] && break
          adb shell input swipe 540 1150 540 750 500; sleep 1.5
        done
        say "    typing: $typing. Before: $(about_keyboard), the slot at ${slot:-(not on screen)}"
        adb exec-out screencap -p > "$OUT/screens/film-search-$typing-before.png"
        adb shell input tap $slot; sleep 5
        say "    after: $(about_keyboard)"
        if adb shell dumpsys input_method | grep -q "mInputShown=true"; then say "- The film search opens with its keyboard (typing before: $typing): PASS"
        else say "- The film search opens with its keyboard (typing before: $typing): FAIL"; adb shell input tap $(where '^Search films$'); sleep 4; fi
        keyboard "Cancel in the film search (typing before: $typing)" '^Cancel$' "film-search-$typing"
      done
    elif [ "$step" = new-version ]; then
      new_version
    elif [ "$step" = film-lists ]; then
      film_lists
    elif [ "$step" = text-size ]; then
      text_size
    elif [[ "$step" = text-size:* ]]; then
      text_size "${step#*:}"
    elif [ "$step" = swipe ]; then
      adb shell input swipe 540 1700 540 600 300; sleep 2
      adb exec-out screencap -p > "$OUT/screens/look-$n-swipe.png"
    else
      if [ "${step%%:*}" != "$size" ]; then
        size="${step%%:*}"
        adb shell settings put system font_scale "$size"; adb shell am force-stop $PKG
        adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 6
        # A finger on the page's title: after typing, Android would put the keyboard's focus on a button and scroll to it.
        adb shell input tap 150 300; sleep 1
      fi
      page="${step#*:}"; link "$page" "look-$n-$size-${page%%/*}"; sleep 3
    fi
    phone_here "looking at $step (step $n)"
    say "- Step $n, $step: PASS"
  done
  adb shell settings put system font_scale 1.0
  exit 0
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
flow "A month of films as a picture" 23-month.yaml
flow "A film friend can be reported" 14-compare-report.yaml
# The checks above don't open these.
for screen in meet-how meet-setup top10 dating; do
  link "$screen" "open-$screen"
  phone_here "opening $screen"
done

# Android closes apps in the background to free memory: the sign-in must survive it.
adb logcat -c
adb shell input keyevent KEYCODE_HOME; sleep 2; adb shell am kill $PKG; sleep 2
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 10
now=$(texts)
if echo "$now" | grep -q "Explore\|Today"; then say "- Still signed in after Android closed the app: PASS"; else say "- Still signed in after Android closed the app: FAIL (on screen: $now)"; crashlog reopen; fi

# When Android reopens the app it also hands over the notification that opened it, all over again: that one must
# not open its page a second time.
adb shell am force-stop $PKG; sleep 1
notification 1
if shows "7pm show"; then
  say "- A tapped notification opens its chat: PASS"
  adb shell input keyevent KEYCODE_HOME; sleep 3
  for _ in 1 2 3 4 5; do adb shell am kill $PKG; sleep 2; running || break; done
  if running; then
    say "- Note: Android would not close the app, so an old notification wasn't checked"
  else
    answer=$(icon)
    shows "Explore"; sleep 5; now=$(texts)
    if echo "$now" | grep -q "Explore" && ! echo "$now" | grep -q "7pm show"; then say "- An old notification doesn't open its chat again: PASS"; else say "- An old notification doesn't open its chat again: FAIL (on screen: $now)"; say "    Android answered: $answer"; crashlog old-notification; fi
  fi
else
  say "- A tapped notification opens its chat: FAIL (on screen: $(texts))"; crashlog notification
fi
# Most are tapped when Android has long closed the app: the tap must arrive all the same (plugins/fresh-start.cjs).
adb shell input keyevent KEYCODE_HOME; sleep 3
if closed_by_android "a notification tapped then"; then
  notification 2
  if shows "7pm show"; then say "- A notification tapped after Android closed the app opens its chat: PASS"; else say "- A notification tapped after Android closed the app opens its chat: FAIL (on screen: $(texts))"; crashlog late-notification; fi
fi

# What people share (ariyoo.app/twotickets/...) opens in the app, on the same screen as in the browser. Google's answer page
# must not: signing in through the browser would end there. (Whether Android asks first is decided by the website's
# assetlinks.json; naming the app goes around that question.)
web_link() { adb shell "am start -W -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d 'https://ariyoo.app/twotickets$1' $PKG" 2>&1 | tr -d '\r' | paste -sd' ' -; }
for shared in "a taste card|/card/?code=ASHA42|ASHA" "a friend's three films|/c/?code=TEN1|Asha"; do
  IFS='|' read -r what address wanted <<< "$shared"
  for how in "with the app closed" "with the app open"; do
    if [ "$how" = "with the app closed" ]; then adb shell am force-stop $PKG; sleep 1; else link home 24-before-a-shared-link; fi
    answer=$(web_link "$address")
    if shows "$wanted"; then say "- A shared link to $what opens it, $how: PASS"; else say "- A shared link to $what opens it, $how: FAIL (on screen: $(texts)) · Android answered: $answer"; crashlog shared-link; fi
    adb exec-out screencap -p > "$OUT/screens/24-shared-$(echo "$address" | cut -d/ -f2)-${how##* }.png"
  done
done
link settings 24-settings-before; web_link "" > /dev/null; sleep 3
if texts | grep -q "Settings"; then say "- The plain address leaves an open app where it is: PASS"; else say "- The plain address leaves an open app where it is: FAIL (on screen: $(texts))"; fi
answer=$(web_link "/google-callback.html")
if echo "$answer" | grep -qi "unable to resolve"; then say "- Google's answer page stays with the browser: PASS"; else say "- Google's answer page stays with the browser: FAIL ($answer)"; fi

# The largest text size Android offers.
adb shell settings put system font_scale 2.0; adb shell am force-stop $PKG
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 8
adb exec-out screencap -p > "$OUT/screens/large-text-today.png"
if [ -n "$(adb shell pidof $PKG)" ]; then say "- Opens with the largest text size: PASS"; else say "- Opens with the largest text size: FAIL"; crashlog large-text; fi
for screen in taste profile settings diary friends friend-challenge compare/u-friend chat/u-friend edit-profile meet-how meet-setup; do
  link "$screen" "large-text-${screen%%/*}"
  phone_here "opening $screen with the largest text size"
done
# The game people share: its tickets and its picture have a fixed size, so large text must not cut them off.
ten=$(python3 "$E2E/top_ten.py" "$OUT/screens" 2> "$OUT/top-ten.err")
say "- ${ten:-My top 10, from the first film to the picture: FAIL (the check itself stopped: $(tail -1 "$OUT/top-ten.err" | cut -c1-200))}"
phone_here "playing the Top 10 game"
case "$ten" in *FAIL*) crashlog top-ten ;; esac
adb shell settings put system font_scale 1.0
film_lists
# Android closes apps it needs room from: twenty taps must not be lost with them.
adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 8
link dating top10-kept; sleep 2
now=$(texts)
if echo "$now" | grep -q "your number 1 is"; then say "- The finished top 10 is still there after Android closed the app: PASS"; else say "- The finished top 10 is still there after Android closed the app: FAIL (on screen: $now)"; crashlog top10-kept; fi

# A link to a screen that doesn't exist says so, with a way back into the app.
adb shell am force-stop $PKG; link no-such-screen wrong-link; sleep 6
now=$(texts)
if echo "$now" | grep -q "find that page" && echo "$now" | grep -q "Open TwoTickets"; then say "- A wrong link says so: PASS"; else say "- A wrong link says so: FAIL (on screen: $now)"; crashlog wrong-link; fi

# 1,500 random taps and swipes inside the app.
phone_here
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
# A fresh start: a question that the random taps left open (say, "Delete this entry?") would cover the chat.
adb shell am force-stop $PKG; sleep 1
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 8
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
offer() {  # name: offers it, opens the app so that it downloads, then opens the app again
  echo "$1" > "$OUT/offer"
  restart; sleep 25; restart; sleep 10
}
if [ -n "$UPDATES" ]; then
  adb logcat -c
  own=$(version); say "- The app starts on its own code: $(echo "$own" | grep -qE '^TwoTickets [0-9.]+$' && echo PASS || echo FAIL) (${own:-no version on screen})"
  offer other-build; got=$(version)
  asked=$(grep -c 'offered other-build' "$OUT/updates.jsonl")
  if [ "$got" = "$own" ] && [ "$asked" -gt 0 ]; then say "- An update made for another build is never used: PASS (offered $asked times)"; else say "- An update made for another build is never used: FAIL (${got:-no version}, offered $asked times)"; fi
  link home 19-other-build; never_offered
  offer good; got=$(version)
  if [ "$got" = "$own+$(id good)" ]; then say "- An update for this build is used from the next start: PASS ($got)"; else say "- An update for this build is used from the next start: FAIL (${got:-no version}, wanted $own+$(id good))"; fi
  adb exec-out screencap -p > "$OUT/screens/19-updated-settings.png"
  adb shell am start -W -a android.intent.action.VIEW -d "twotickets:///home" $PKG > /dev/null 2>&1
  if shows "Explore|Today"; then say "- Still signed in, on the update: PASS"; else say "- Still signed in, on the update: FAIL (on screen: $(texts))"; fi
  offer broken; rm -f "$OUT/offer"; sleep 10
  how="by itself"; got=""
  if running; then got=$(version); fi
  if [ -z "$got" ]; then how="at the next start"; adb exec-out screencap -p > "$OUT/screens/20-broken-update.png"; restart; sleep 10; got=$(version); fi
  broken=$(grep -c "downloaded /updates/broken.js" "$OUT/updates.jsonl")
  if [ "$broken" -gt 0 ] && echo "$got" | grep -qE '^TwoTickets [0-9.]+(\+[0-9a-f]{8})?$' && [ "$got" != "$own+$(id broken)" ]; then say "- An update that crashes at start is dropped, and the app opens again $how: PASS (runs $got)"; else say "- An update that crashes at start is dropped, and the app opens again: FAIL (${got:-no version}, downloaded $broken times)"; fi
  adb logcat -d -s dev.expo.updates:V > "$OUT/logcat-updates.txt" 2>/dev/null
  grep -oE '"message":"[^"]*(rror|falling back|launching|crash)[^"]*"' "$OUT/logcat-updates.txt" | awk '!seen[$0]++' | tail -12 | cut -c1-260 | sed 's/^/    | /' >> "$SUM"
  tail -4 "$OUT/updates.jsonl" | cut -c1-300 | sed 's/^/    | /' >> "$SUM"
  new_version
fi

# Google is the only way to join, so its window must never be a dead end. Here it can't sign anyone in (the test build
# isn't registered with Google, like a store build whose signing key is missing in Google Cloud): the app must go on to
# Google in the browser by itself, or on the next tap when the window was closed, and come back signed in. (Last, as
# Google's refusal is an error that the app reports.)
# ("displays" is what's on now. All of "dumpsys window" starts with how things were when an app last froze, if one did.)
front() { adb shell dumpsys window displays 2>/dev/null | grep -m1 mCurrentFocus | tr -d '\r'; }
# Chrome's first-run and notification questions would cover the page.
adb shell "echo '_ --disable-fre --no-first-run --no-default-browser-check' > /data/local/tmp/chrome-command-line"
adb shell am set-debug-app --persistent com.android.chrome > /dev/null 2>&1
adb shell pm grant com.android.chrome android.permission.POST_NOTIFICATIONS > /dev/null 2>&1
# Older virtual phones have a second browser, made for testing: Android would ask each time which of the two to open.
adb shell pm disable-user --user 0 org.chromium.webview_shell > /dev/null 2>&1
adb logcat -c
to_google() {  # from the Google button to Google's page in the browser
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
    # Google's window is closed already, only its message couldn't be read yet: one more Back would leave the app.
    elif front | grep -q "$PKG.MainActivity"; then sleep 2
    else adb shell input keyevent KEYCODE_BACK; sleep 3; fi
  done
}
if flow "The one button asks Google" 15-google.yaml; then
  allow_notifications # the flow starts with a freshly installed app
  to_google
  adb exec-out screencap -p > "$OUT/screens/17-google-browser.png"
  if flow "Google opens in the browser $how, and comes back signed in" 17-google-browser.yaml; then :; else say "    in front: $(front)"; fi
  if texts | grep -q "web version"; then say "- Nothing sends people to the web version: FAIL"; else say "- Nothing sends people to the web version: PASS"; fi
fi
# A phone with little memory closes the app while the browser is in front: Google's answer opens it again, signed in.
if flow "The one button asks Google, on a phone with little memory" 15-google.yaml; then
  allow_notifications # the flow starts with a freshly installed app
  to_google
  if closed_by_android "signing in on a phone with little memory"; then
    if flow "Google's answer signs in after Android closed the app" 17-google-browser.yaml; then :; else say "    in front: $(front)"; fi
  fi
fi

# Someone new: after Google, their name and age on one screen, then the account is made with the same answer from Google.
curl -s "http://localhost:4010/newcomer"
if flow "The one button asks Google, for someone new" 15-google.yaml; then
  allow_notifications
  to_google
  if flow "Someone new comes back from Google to a few questions" 19-signup.yaml; then
    keyboard "sign-up's Continue button" '^Continue$' signup-name
    say "- $(python3 - "$OUT/signup-name-ui.xml" <<'PY'
import re, sys, xml.etree.ElementTree as ET
boxes = [list(map(int, re.findall(r'\d+', n.get('bounds')))) for n in ET.parse(sys.argv[1]).iter('node') if n.get('class') == 'android.widget.EditText']
same = len(boxes) == 2 and boxes[0][0] == boxes[1][0] and boxes[0][2] == boxes[1][2]
print(f"The name and age boxes start and end together: {'PASS' if same else 'FAIL'} ({boxes})")
PY
)"
    if flow "Continue works with the keyboard open" 20-signup-continue.yaml; then
      # The box itself: the middle of its line is a link to the Terms.
      adb shell input tap $(where 'accept the' start); sleep 1
      flow "The account is made without Google a second time" 21-signup-done.yaml
      exactly "One account was made" 'POST /auth/google","body":{.*"profile' 1
    fi
  else say "    in front: $(front)"; fi
fi

# While the server is away its host answers in its place: the app must not give up, nor show the host's own words.
if flow "Tester login, before the server goes away" 03-login.yaml; then
  allow_notifications
  curl -s "http://localhost:4010/away?visits=4"
  flow "Turned away while the server is away, the app says so and logs in when it's back" 18-login-away.yaml
fi

# People with the largest text size comes last of all: the emulator's older drawing engine ended there on Android 14, and
# everything above must be checked all the same.
live
adb shell settings put system font_scale 2.0; adb shell am force-stop $PKG
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1; sleep 8
link dating large-text-dating; sleep 3
phone_here "opening People with the largest text size"
say "- Opens People with the largest text size: PASS"
adb shell settings put system font_scale 1.0

grep "^not canned" "$OUT/fake-api.log" | sort | uniq -c | sort -rn | head -20 > "$OUT/not-canned.txt"
exit 0
