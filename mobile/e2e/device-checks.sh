#!/usr/bin/env bash
# Experiment (never merged): how Chrome on Android sizes Google's page in a pop-up against the same tab.
set -u
OUT="$2"; E2E="$(cd "$(dirname "$0")" && pwd)"; mkdir -p "$OUT/screens"; SUM="$OUT/summary.md"; : > "$SUM"
say() { echo "$*" | tee -a "$SUM"; }
export PATH="$PATH:$HOME/.maestro/bin" MAESTRO_CLI_NO_ANALYTICS=1
node "$E2E/fake-api.mjs" 4010 "$OUT" > "$OUT/api.log" 2>&1 & P=$!; trap 'kill $P' EXIT
adb root; sleep 3
adb shell settings put global hide_error_dialogs 1
adb shell "echo '_ --disable-fre --no-first-run --no-default-browser-check' > /data/local/tmp/chrome-command-line"
adb shell am set-debug-app --persistent com.android.chrome
adb shell pm grant com.android.chrome android.permission.POST_NOTIFICATIONS
say "Chrome $(adb shell dumpsys package com.android.chrome | grep -m1 versionName | tr -d '\r')"
sleep 10
for mode in popup tab gpopup gtab; do
  adb shell am force-stop com.android.chrome; sleep 1
  adb shell "am start -a android.intent.action.VIEW -d 'http://10.0.2.2:4010/try?m=$mode' com.android.chrome" > /dev/null
  sleep 12
  printf 'appId: com.android.chrome\n---\n- tapOn: {text: "No thanks", optional: true}\n- tapOn: "Try it"\n' > /tmp/try.yaml
  maestro test /tmp/try.yaml > "$OUT/$mode.log" 2>&1 || tail -5 "$OUT/$mode.log"
  sleep 12
  adb exec-out screencap -p > "$OUT/screens/$mode.png"
  adb shell uiautomator dump /sdcard/n.xml > /dev/null 2>&1
  say "- $mode: $(adb shell cat /sdcard/n.xml | grep -oE 'text="[^"]+"' | head -12 | paste -sd' ' - | cut -c1-300)"
done
exit 0
