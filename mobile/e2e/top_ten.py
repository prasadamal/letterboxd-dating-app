"""Plays "My top 10 of 2026" on the phone the way a person does: taps films until ten are in, then one of each two
until the list is finished, and opens Android's share sheet with the picture. device-checks.sh runs it with the
largest text size; the pictures it takes show whether words are cut off.

Usage: python3 top_ten.py folder-for-screens
Prints one line with PASS or FAIL.
"""
import re, subprocess, sys, time, xml.etree.ElementTree as ET

out = sys.argv[1]
DUMP = '/sdcard/ten.xml'


def adb(*args, binary=False):
    done = subprocess.run(['adb', *args], capture_output=True, timeout=60).stdout
    return done if binary else done.decode(errors='ignore')


def screen():
    """What is on screen: (words, kind of control, ticked, left, top, right, bottom)."""
    adb('shell', 'uiautomator', 'dump', DUMP)
    raw = adb('exec-out', 'cat', DUMP)
    try:
        tree = ET.fromstring(raw[raw.index('<?xml'):])
    except (ValueError, ET.ParseError):
        return []
    return [
        ((n.get('content-desc') or n.get('text') or '').strip(), n.get('class', '').split('.')[-1], n.get('checked') == 'true', *map(int, re.findall(r'\d+', n.get('bounds'))))
        for n in tree.iter('node') if len(re.findall(r'\d+', n.get('bounds', ''))) == 4
    ]


def tap(node):
    adb('shell', 'input', 'tap', str((node[3] + node[5]) // 2), str((node[4] + node[6]) // 2))


def picture(name):
    open(f'{out}/{name}.png', 'wb').write(adb('exec-out', 'screencap', '-p', binary=True))


def fail(why):
    words = ' | '.join(n[0] for n in screen() if n[0])[:400]
    picture('FAILED-top-ten')
    print(f'My top 10, from the first film to the picture: FAIL ({why}; on screen: {words})')
    sys.exit()


def find(pattern, seconds=20):
    end = time.time() + seconds
    while time.time() < end:
        for node in screen():
            if re.search(pattern, node[0]):
                return node
        time.sleep(1)
    fail(f'no "{pattern}"')


adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', 'twotickets:///top10', 'app.ariyoo.twotickets')
tap(find(r'^Start$'))
find(r'^WHICH ONES COULD')

# Ten films, a screenful at a time. A ticket that is partly under the foot of the page is left for later.
count = 0
for page in range(12):
    nodes = screen()
    films = [n for n in nodes if n[1] == 'CheckBox']
    tall = max((n[6] - n[4] for n in films), default=0)
    foot = next((n[4] for n in nodes if re.search(r'^(Tap at least two|Put my \d+ in order)$', n[0])), 10 ** 6)
    for n in films:
        if count < 10 and not n[2] and n[6] - n[4] > tall * 0.9 and n[6] < foot:
            tap(n)
            count += 1
    if page == 1 or count == 10:
        picture('large-text-top10-choose')
    if count == 10:
        break
    adb('shell', 'input', 'swipe', '540', '1500', '540', '700', '400')
    time.sleep(1)
tap(find(r'^Put my 10 in order$', 8))

taps = 0
while True:
    nodes = screen()
    if any(re.search(r'^Share the picture$', n[0]) for n in nodes):
        break
    tickets = [n for n in nodes if n[1] == 'Button' and n[0] not in ('Undo the last tap', 'Close')]
    if taps == 2:
        picture('large-text-top10-pair')
    if len(tickets) != 2 or taps > 60:
        fail(f'{len(tickets)} tickets on the table after {taps} taps')
    tap(tickets[taps % 2])
    taps += 1
    time.sleep(0.7)
time.sleep(1)
picture('large-text-top10-done')

def share(name):
    """Taps "Share the picture" and waits for Android's share sheet."""
    tap(find(r'^Share the picture$'))
    for _ in range(15):
        # "displays" is what's on now. All of "dumpsys window" starts with how things were when an app last froze, if one
        # did: the phone's own home app does at times, and this check then read "home screen" with the share sheet open.
        front = re.search(r'mCurrentFocus=.*', adb('shell', 'dumpsys', 'window', 'displays'))
        front = front or re.search(r'mCurrentFocus=.*', adb('shell', 'dumpsys', 'window', 'windows'))  # Android 9 and older say it here
        if front and re.search(r'chooser|resolver|sharesheet', front[0], re.I):
            break
        time.sleep(1)
    else:
        fail(f'the share sheet didn’t open: {front[0][:120] if front else "?"}')
    time.sleep(3)
    picture(name)
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
    time.sleep(1)


share('large-text-top10-share')
# The second look of the picture.
tap(find(r'^Tickets$'))
time.sleep(1)
picture('large-text-top10-tickets')
share('large-text-top10-tickets-share')
print(f'My top 10, from the first film to the picture: PASS (ten films, {taps} taps, then the share sheet for both looks)')
