"""Which part of the Android emulator crashed, read from the crash report it leaves on the test machine.

The emulator catches its own crashes, so neither the kernel's log nor its output names them. This reads the newest
report (a "minidump") just far enough to say: the kind of error, and the library each address on the crashed
thread's stack belongs to. An app can't end a real phone this way; it tells an app fault from an emulator fault.
"""
import glob
import os
import struct
import sys

PLACES = ['/tmp/android-*', os.path.expanduser('~/.android'), os.path.expanduser('~/.cache/Google')]


def newest():
    found = []
    for place in PLACES:
        for root in glob.glob(place):
            for folder, _, names in os.walk(root):
                found += [os.path.join(folder, n) for n in names if n.endswith('.dmp')]
    return max(found, key=os.path.getmtime) if found else None


def main():
    path = newest()
    if not path:
        print('The emulator left no crash report (looked in ' + ', '.join(PLACES) + ')')
        return
    data = open(path, 'rb').read()
    print(f'Crash report: {path} ({len(data)} bytes)')
    magic, _, streams, directory = struct.unpack_from('<4sIII', data, 0)
    if magic != b'MDMP':
        print('not a minidump')
        return
    where = {}
    for i in range(streams):
        kind, size, at = struct.unpack_from('<III', data, directory + 12 * i)
        where[kind] = (at, size)
    modules = []
    if 4 in where:
        at = where[4][0]
        count, = struct.unpack_from('<I', data, at)
        for i in range(count):
            base, size, _, _, name_at = struct.unpack_from('<QIIII', data, at + 4 + 108 * i)
            length, = struct.unpack_from('<I', data, name_at)
            modules.append((base, base + size, os.path.basename(data[name_at + 4:name_at + 4 + length].decode('utf-16-le', 'replace'))))

    def owner(address):
        for start, end, name in modules:
            if start <= address < end:
                return f'{name}+0x{address - start:x}'
        return None

    if 6 not in where:
        print('no error in the report')
        return
    at = where[6][0]
    thread, _, code, flags, _, address = struct.unpack_from('<IIIIQQ', data, at)
    context_size, context_at = struct.unpack_from('<II', data, at + 8 + 152)
    # For Linux the code is the signal: 4 = illegal instruction, 6 = it gave up by itself (abort), 11 = bad memory.
    print(f'signal {code}, address 0x{address:x} ({owner(address) or "no library"})')
    pointer = 0
    if context_size >= 0x100:
        pointer, = struct.unpack_from('<Q', data, context_at + 0xF8)  # x86-64: rip
        print(f'stopped in {owner(pointer) or hex(pointer)}')
    # The crashed thread's stack: every word that points into a library, nearest first. A rough list, good enough.
    if 3 in where:
        at = where[3][0]
        count, = struct.unpack_from('<I', data, at)
        for i in range(count):
            number, _, _, _, _, start, size, stack_at = struct.unpack_from('<IIIIQQII', data, at + 4 + 48 * i)
            if number != thread:
                continue
            seen = []
            for word in range(0, size - 7, 8):
                value, = struct.unpack_from('<Q', data, stack_at + word)
                name = owner(value)
                if name and (not seen or seen[-1].split('+')[0] != name.split('+')[0]):
                    seen.append(name)
                if len(seen) == 14:
                    break
            print('called from ' + ' < '.join(seen))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:  # a broken report must not hide the check's own result
        print(f'could not read the crash report: {type(error).__name__}: {error}', file=sys.stderr)
