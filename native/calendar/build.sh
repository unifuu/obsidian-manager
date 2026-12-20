#!/usr/bin/env bash
set -euo pipefail
[[ "$(uname -s)" == Darwin ]] || exit 0
cd "$(dirname "$0")/../.."
app="build/Manager Calendar.app"
mkdir -p "$app/Contents/MacOS"
cp native/calendar/Info.plist "$app/Contents/Info.plist"
xcrun clang -fobjc-arc -O2 -mmacosx-version-min=11.0 -arch arm64 -arch x86_64 -framework AppKit -framework EventKit native/calendar/main.m -o "$app/Contents/MacOS/ManagerCalendar"
xcrun clang -fobjc-arc -O2 -mmacosx-version-min=11.0 -arch arm64 -arch x86_64 -framework AppKit -framework QuartzCore native/reminder/main.m -o "$app/Contents/MacOS/ManagerReminder"
codesign --force --sign - "$app/Contents/MacOS/ManagerReminder"
codesign --force --sign - "$app"
