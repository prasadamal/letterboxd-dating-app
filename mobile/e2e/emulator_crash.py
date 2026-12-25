"""How the Android emulator itself ended, when it did: by which signal, and in which of its libraries.

An app can't switch off a real phone; this tells a fault of the emulator's own drawing code from a fault in the app.
The emulator says nothing when it dies, so device-checks.sh has Linux keep a core file (/tmp/emulator-core.<signal>.<pid>).
This reads just enough of it: the thread that crashed, where it stood, and the libraries it was called from.

    python3 emulator_crash.py [core file]
"""
import glob
import os
import struct
import sys

SIGNALS = {4: 'illegal instruction', 5: 'trap', 6: 'gave up by itself (abort)', 7: 'bus error', 8: 'arithmetic', 9: 'killed', 11: 'bad memory address'}


def notes(data, start, size):
    end = start + size
    while start + 12 <= end:
        name_size, body_size, kind = struct.unpack_from('<III', data, start)
        body = start + 12 + (name_size + 3) // 4 * 4
        yield kind, body, body_size
        start = body + (body_size + 3) // 4 * 4


def main():
    found = sys.argv[1:] or sorted(glob.glob('/tmp/emulator-core.*'), key=os.path.getmtime)
    if not found:
        print('No core file: the emulator was not ended by a crash (it closed by itself, or was killed)')
        return
    path = found[-1]
    with open(path, 'rb') as file:
        head = file.read(64)
        if head[:4] != b'\x7fELF':
            print(f'{path} is not a core file')
            return
        table, = struct.unpack_from('<Q', head, 32)
        entry_size, entries = struct.unpack_from('<HH', head, 54)
        file.seek(table)
        raw = file.read(entry_size * entries)
        segments = [struct.unpack_from('<IIQQQQQQ', raw, i * entry_size) for i in range(entries)]
        note = next(s for s in segments if s[0] == 4)
        file.seek(note[2])
        data = file.read(note[5])

        thread = None
        fault = None
        libraries = []
        for kind, at, size in notes(data, 0, len(data)):
            if kind == 1 and thread is None:  # the first thread listed is the one that crashed
                signal, = struct.unpack_from('<H', data, at + 12)
                registers = struct.unpack_from('<27Q', data, at + 112)
                thread = (signal, registers[16], registers[19])
            elif kind == 0x53494749 and fault is None:
                fault = struct.unpack_from('<iii', data, at) + struct.unpack_from('<Q', data, at + 16)
            elif kind == 0x46494C45:
                count, _ = struct.unpack_from('<QQ', data, at)
                names = data[at + 16 + 24 * count:at + size].split(b'\0')
                for i in range(count):
                    start, end, _ = struct.unpack_from('<QQQ', data, at + 16 + 24 * i)
                    libraries.append((start, end, os.path.basename(names[i].decode('utf-8', 'replace'))))
        first = {}
        for start, _, name in libraries:
            first[name] = min(first.get(name, start), start)

        def owner(address):
            for start, end, name in libraries:
                if start <= address < end:
                    return f'{name}+0x{address - first[name]:x}'
            return None

        signal, pointer, stack = thread
        print(f'{os.path.basename(path)}: signal {signal}, {SIGNALS.get(signal, "?")}' + (f', at address 0x{fault[3]:x}' if fault else ''))
        print(f'stopped in {owner(pointer) or f"code made while running (0x{pointer:x})"}')
        for kind, _, offset, address, _, in_file, in_memory, _ in segments:
            if kind == 1 and address <= stack < address + in_memory:
                print(f'stack: {stack - address} bytes from the lower end of a piece of {in_memory}')
                if in_file > stack - address:
                    file.seek(offset + stack - address)
                    words = file.read(min(in_file - (stack - address), 1 << 16))
                    chain = []
                    for i in range(0, len(words) - 7, 8):
                        name = owner(struct.unpack_from('<Q', words, i)[0])
                        if name and (not chain or chain[-1].split('+')[0] != name.split('+')[0]):
                            chain.append(name)
                        if len(chain) == 16:
                            break
                    print('called from ' + ' < '.join(chain))
                break


if __name__ == '__main__':
    try:
        main()
    except Exception as error:  # a broken file must not hide the check's own result
        print(f'could not read it: {type(error).__name__}: {error}')
