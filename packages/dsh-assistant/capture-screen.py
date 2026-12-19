#!/usr/bin/env python3
"""Capture the current GNOME desktop as a PNG for DeepDive's screen tools.

The direct org.gnome.Shell.Screenshot D-Bus method is denied to ordinary
applications on current GNOME; the compositor's Screencast interface is not.
We start a very short screencast, stop it while our connection is still open,
then take the last frame with ffmpeg. Nothing is left running after this
script exits; the caller owns and removes the output directory.

Usage: capture-screen.py <out.png>
Prints one JSON object on success: {"ok": true, "path", "width", "height"}
"""

import json
import os
import shutil
import subprocess
import sys
import time

try:
    import gi

    gi.require_version("Gio", "2.0")
    from gi.repository import Gio, GLib
except Exception as error:  # pragma: no cover - environment dependent
    print(f"PyGObject/Gio is unavailable: {error}", file=sys.stderr)
    sys.exit(2)

SERVICE = "org.gnome.Shell.Screencast"
OBJECT_PATH = "/org/gnome/Shell/Screencast"
INTERFACE = "org.gnome.Shell.Screencast"


def call(bus, method, parameters, reply_type, timeout_ms=5000):
    return bus.call_sync(
        SERVICE,
        OBJECT_PATH,
        INTERFACE,
        method,
        parameters,
        GLib.VariantType.new(reply_type),
        Gio.DBusCallFlags.NONE,
        timeout_ms,
        None,
    )


def fail(message):
    print(message, file=sys.stderr)
    sys.exit(1)


def main():
    if len(sys.argv) != 2 or not sys.argv[1].lower().endswith(".png"):
        fail("usage: capture-screen.py <out.png>")

    output = os.path.abspath(sys.argv[1])
    directory = os.path.dirname(output)
    if not os.path.isdir(directory):
        fail(f"output directory does not exist: {directory}")
    if shutil.which("ffmpeg") is None:
        fail("ffmpeg is required to read the screencast frame")
    if shutil.which("ffprobe") is None:
        fail("ffprobe is required to read the screencast dimensions")

    # Starting and stopping the recording over the same session-bus connection
    # keeps the screencast owned by this process for its whole short life.
    bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    if bus is None:
        fail("no session D-Bus connection")
    template = os.path.join(directory, "deepdive-capture")
    options = {"draw-cursor": GLib.Variant("b", False)}
    started = call(bus, "Screencast", GLib.Variant("(sa{sv})", (template, options)), "(bs)")

    success, filename = started.unpack()
    if not success or not filename:
        fail("the compositor refused to start a screen capture")

    time.sleep(0.55)
    try:
        call(bus, "StopScreencast", None, "(b)", timeout_ms=3000)
    except Exception:
        # If it already ended on its own, the file is still usable.
        pass
    time.sleep(0.12)

    recording = filename if os.path.exists(filename) else f"{filename}.webm"
    if not os.path.exists(recording):
        fail("the compositor did not write a recording")

    # The last frame has the most settled desktop state. If a zero-length or
    # malformed tail makes -sseof unusable, fall back to the first frame.
    extract = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-sseof", "-0.15",
        "-i", recording, "-frames:v", "1", "-y", output,
    ]
    result = subprocess.run(extract, capture_output=True, text=True)
    if result.returncode != 0 or not os.path.exists(output):
        fallback = [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-i", recording,
            "-frames:v", "1", "-y", output,
        ]
        result = subprocess.run(fallback, capture_output=True, text=True)
    if result.returncode != 0 or not os.path.exists(output):
        fail(f"could not extract a frame: {result.stderr.strip() or 'ffmpeg failed'}")

    probe = subprocess.run(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=width,height", "-of", "csv=p=0", output,
        ],
        capture_output=True,
        text=True,
    )
    if probe.returncode != 0:
        fail(f"could not read the captured frame: {probe.stderr.strip() or 'ffprobe failed'}")
    parts = probe.stdout.strip().split(",")
    try:
        width, height = int(parts[0]), int(parts[1])
    except (IndexError, ValueError):
        fail(f"unexpected frame dimensions: {probe.stdout!r}")

    print(json.dumps({"ok": True, "path": output, "width": width, "height": height}))


if __name__ == "__main__":
    main()
