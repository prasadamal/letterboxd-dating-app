#!/usr/bin/env bash
# Small copies of a folder's pictures in the log, for whoever can open the log but not the results' own file. On a Mac.
# Back into files: lines "PIC <name> <part> <text>", the parts of one name joined, base64, JPEG.
#
#   bash e2e/ios/pictures-in-log.sh folder
SMALL="$(mktemp -d)"
find "$1" -name '*.png' | sort | while read -r file; do
  name="$(basename "$file" .png | tr ' ' '-')"
  sips -Z 1000 -s format jpeg -s formatOptions 55 "$file" --out "$SMALL/$name.jpg" > /dev/null 2>&1 || continue
  base64 -i "$SMALL/$name.jpg" | tr -d '\n' | fold -w 8000 | awk -v name="$name" '{ print "PIC", name, NR - 1, $0 }'
done
rm -rf "$SMALL"
