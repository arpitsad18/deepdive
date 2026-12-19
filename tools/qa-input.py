#!/usr/bin/env python3
"""
Dev-only QA input injector for Linux (uinput).

Why this exists: xdotool's XTest pointer does not reach XWayland windows
reliably on GNOME Wayland, and synthetic DOM events cannot prove that real
hover -> focus -> typing works. This helper creates a temporary virtual
absolute pointer and keyboard through /dev/uinput, then runs a short script
from stdin. It is never loaded by the app itself.

Usage:
  printf 'move 1724 1000\nsleep 0.8\ntype Hello\nkey ENTER\n' | python3 tools/qa-input.py

Commands:
  move X Y       absolute pointer position in screen pixels
  click [left|right]
  type TEXT      US keyboard text (letters, digits, common punctuation)
  key NAME       ENTER, ESC, TAB, BACKSPACE, SPACE
  sleep SECONDS
"""
import fcntl
import os
import struct
import sys
import time

# Linux input event codes
EV_SYN = 0x00
EV_KEY = 0x01
EV_ABS = 0x03
SYN_REPORT = 0x00
ABS_X = 0x00
ABS_Y = 0x01
BTN_LEFT = 0x110
BTN_RIGHT = 0x111

KEY_ESC = 1
KEY_ENTER = 28
KEY_LEFTSHIFT = 42
KEY_BACKSPACE = 14
KEY_TAB = 15
KEY_SPACE = 57

# uinput ioctls
UI_DEV_CREATE = 0x5501
UI_DEV_DESTROY = 0x5502
UI_DEV_SETUP = 0x405C5503
UI_SET_EVBIT = 0x40045564
UI_SET_KEYBIT = 0x40045565
UI_SET_ABSBIT = 0x40045567
UI_ABS_SETUP = 0x401C5504

SCREEN_W = 1919
SCREEN_H = 1079

# US QWERTY: character -> (linux keycode, needs shift)
CHAR_MAP = {
    'a': (30, False), 'b': (48, False), 'c': (46, False), 'd': (32, False),
    'e': (18, False), 'f': (33, False), 'g': (34, False), 'h': (35, False),
    'i': (23, False), 'j': (36, False), 'k': (37, False), 'l': (38, False),
    'm': (50, False), 'n': (49, False), 'o': (24, False), 'p': (25, False),
    'q': (16, False), 'r': (19, False), 's': (31, False), 't': (20, False),
    'u': (22, False), 'v': (47, False), 'w': (17, False), 'x': (45, False),
    'y': (21, False), 'z': (44, False),
    '1': (2, False), '2': (3, False), '3': (4, False), '4': (5, False),
    '5': (6, False), '6': (7, False), '7': (8, False), '8': (9, False),
    '9': (10, False), '0': (11, False),
    ' ': (57, False), '.': (52, False), ',': (51, False), "'": (40, False),
    '-': (12, False), ';': (39, False), '/': (53, False), '=': (13, False),
    '!': (2, True), '@': (3, True), '#': (4, True), '$': (5, True),
    '%': (6, True), '^': (7, True), '&': (8, True), '*': (9, True),
    '(': (10, True), ')': (11, True), '?': (53, True), ':': (39, True),
    '"': (40, True), '+': (13, True), '_': (12, True),
    'A': (30, True), 'B': (48, True), 'C': (46, True), 'D': (32, True),
    'E': (18, True), 'F': (33, True), 'G': (34, True), 'H': (35, True),
    'I': (23, True), 'J': (36, True), 'K': (37, True), 'L': (38, True),
    'M': (50, True), 'N': (49, True), 'O': (24, True), 'P': (25, True),
    'Q': (16, True), 'R': (19, True), 'S': (31, True), 'T': (20, True),
    'U': (22, True), 'V': (47, True), 'W': (17, True), 'X': (45, True),
    'Y': (21, True), 'Z': (44, True),
}

KEY_NAMES = {
    'ENTER': KEY_ENTER, 'RETURN': KEY_ENTER, 'ESC': KEY_ESC, 'ESCAPE': KEY_ESC,
    'TAB': KEY_TAB, 'BACKSPACE': KEY_BACKSPACE, 'SPACE': KEY_SPACE,
}


class UinputDevice:
    def __init__(self, name, keys=(), abs_axes=()):
        self.fd = os.open('/dev/uinput', os.O_WRONLY | os.O_NONBLOCK)
        try:
            fcntl.ioctl(self.fd, UI_SET_EVBIT, EV_KEY)
            if keys:
                for code in keys:
                    fcntl.ioctl(self.fd, UI_SET_KEYBIT, code)
            if abs_axes:
                fcntl.ioctl(self.fd, UI_SET_EVBIT, EV_ABS)
                for axis, minimum, maximum in abs_axes:
                    fcntl.ioctl(self.fd, UI_SET_ABSBIT, axis)
                    setup = struct.pack('HHiiiiii', axis, 0, 0, minimum, maximum, 0, 0, 0)
                    fcntl.ioctl(self.fd, UI_ABS_SETUP, bytearray(setup))
            setup = struct.pack(
                'HHHH80sI',
                0x03, 0x1, 0x1, 0x1,
                name.encode('utf-8')[:79].ljust(80, b'\0'),
                0,
            )
            fcntl.ioctl(self.fd, UI_DEV_SETUP, bytearray(setup))
            fcntl.ioctl(self.fd, UI_DEV_CREATE)
        except Exception:
            os.close(self.fd)
            raise

    def emit(self, kind, code, value):
        event = struct.pack('=qqHHi', 0, 0, kind, code, value)
        os.write(self.fd, event)

    def syn(self):
        self.emit(EV_SYN, SYN_REPORT, 0)

    def close(self):
        try:
            fcntl.ioctl(self.fd, UI_DEV_DESTROY)
        except OSError:
            pass
        try:
            os.close(self.fd)
        except OSError:
            pass


def wait_for_device(seconds=0.55):
    time.sleep(seconds)


def make_pointer():
    return UinputDevice(
        'DeepDive QA Pointer',
        keys=[BTN_LEFT, BTN_RIGHT],
        abs_axes=[(ABS_X, 0, SCREEN_W), (ABS_Y, 0, SCREEN_H)],
    )


def make_keyboard():
    used = {KEY_LEFTSHIFT, KEY_ENTER, KEY_ESC, KEY_TAB, KEY_BACKSPACE, KEY_SPACE}
    for code, _shift in CHAR_MAP.values():
        used.add(code)
    return UinputDevice('DeepDive QA Keyboard', keys=sorted(used))


def move_pointer(pointer, x, y):
    x = max(0, min(SCREEN_W, int(x)))
    y = max(0, min(SCREEN_H, int(y)))
    pointer.emit(EV_ABS, ABS_X, x)
    pointer.emit(EV_ABS, ABS_Y, y)
    pointer.syn()


def click(pointer, right=False):
    button = BTN_RIGHT if right else BTN_LEFT
    pointer.emit(EV_KEY, button, 1)
    pointer.syn()
    time.sleep(0.04)
    pointer.emit(EV_KEY, button, 0)
    pointer.syn()


def press_key(pointer, keyboard, code, shift=False):
    if shift:
        keyboard.emit(EV_KEY, KEY_LEFTSHIFT, 1)
        keyboard.syn()
        time.sleep(0.02)
    keyboard.emit(EV_KEY, code, 1)
    keyboard.syn()
    time.sleep(0.025)
    keyboard.emit(EV_KEY, code, 0)
    keyboard.syn()
    if shift:
        time.sleep(0.015)
        keyboard.emit(EV_KEY, KEY_LEFTSHIFT, 0)
        keyboard.syn()


def type_text(keyboard, text):
    for char in text:
        if char == '\n':
            press_key(None, keyboard, KEY_ENTER)
            continue
        mapping = CHAR_MAP.get(char)
        if mapping is None:
            print(f'qa-input: skipping unsupported character {char!r}', file=sys.stderr)
            continue
        code, shift = mapping
        press_key(None, keyboard, code, shift)
        time.sleep(0.018)


def main():
    pointer = make_pointer()
    keyboard = make_keyboard()
    wait_for_device(0.65)
    try:
        for raw in sys.stdin:
            line = raw.rstrip('\n')
            if not line.strip():
                continue
            command, _, rest = line.partition(' ')
            command = command.strip().lower()
            rest = rest.strip()
            if command == 'move':
                parts = rest.split()
                if len(parts) != 2:
                    raise SystemExit('move needs X Y')
                move_pointer(pointer, parts[0], parts[1])
            elif command == 'click':
                click(pointer, right=(rest.lower() == 'right'))
            elif command == 'type':
                type_text(keyboard, rest)
            elif command == 'key':
                name = rest.upper()
                if name in KEY_NAMES:
                    press_key(None, keyboard, KEY_NAMES[name])
                elif name in CHAR_MAP:
                    code, shift = CHAR_MAP[name]
                    press_key(None, keyboard, code, shift)
                else:
                    raise SystemExit(f'unknown key {rest!r}')
            elif command == 'sleep':
                time.sleep(float(rest))
            else:
                raise SystemExit(f'unknown command {command!r}')
    finally:
        time.sleep(0.05)
        keyboard.close()
        pointer.close()


if __name__ == '__main__':
    main()
