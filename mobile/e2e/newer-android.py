#!/usr/bin/env python3
"""Does the built app ask an older phone for a class that only newer Android versions have?

R8 merges small classes that look alike. A field that held, say, a LogSessionId (Android 12) then holds "anything", and wherever it is
read, R8 writes "this is a LogSessionId". Android 11 and older don't know that class and close the app, even when the field is empty. The
code in front of it that asks for the Android version is gone, because there never was a need for one.

newer-android.py api-versions.xml minSdk file.txt...   (the files are what `dexdump -d` says of each classes*.dex)
"""
import re
import sys
import xml.etree.ElementTree as ET

versions, lowest, files = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
newer = {}
for c in ET.parse(versions).getroot().iter('class'):
    since = c.get('since', '1').split('.')[0]
    if since.isdigit() and int(since) > lowest:
        newer['L' + c.get('name') + ';'] = int(since)

found = []
for path in files:
    method, code = None, []

    def look():
        for i, line in enumerate(code):
            m = re.search(r'(check-cast|instance-of|const-class) (v\d+).*?(L[\w/$]+;)', line)
            if not m or m.group(3) not in newer or m.group(1) != 'check-cast':
                continue
            # Straight out of a field that holds "anything" (a copy from one register to another may stand between).
            before = [l for l in code[max(0, i - 4):i] if 'iget-object' in l or 'sget-object' in l]
            if not before or not before[-1].split('//')[0].rstrip().endswith(':Ljava/lang/Object;'):
                continue
            # Asked for the Android version earlier in the same method: meant that way.
            guarded = any('SDK_INT' in l for l in code[:i])
            found.append((method, m.group(3), newer[m.group(3)], guarded, code[max(0, i - 3):i + 1]))

    for line in open(path, errors='replace'):
        m = re.match(r'^[0-9a-f]+: +\|\[[0-9a-f]+\] (.*)$', line)
        if m:
            if method:
                look()
            method, code = m.group(1), []
        elif method and re.search(r'\|[0-9a-f]{4}: ', line):
            code.append(line.split('|', 1)[1].rstrip())
    if method:
        look()

open_ones = [f for f in found if not f[3]]
for method, cls, since, guarded, lines in found:
    print(f"  {'asks first' if guarded else 'NOT ASKED '}  {cls[1:-1]} (Android API {since}) in {method[:150]}")
    if not guarded:
        for l in lines:
            print('      ' + l[:150])
print(f'  {len(newer)} classes are newer than API {lowest}; {len(found)} read out of a field that holds anything, {len(open_ones)} of them without asking for the version')
