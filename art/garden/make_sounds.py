"""Cuts the Garden's sounds out of recordings and packs them, one after another, into src/assets/garden/garden-sounds.m4a, with
garden-sounds.json saying where each lies. The recordings are Creative Commons 0, from freesound.org; the asset register names their
makers. They are not kept here: save each sound's preview as <number>.mp3 in a folder of its own. It needs macOS (afconvert) and numpy:

    /Applications/Blender.app/Contents/Resources/4.2/python/bin/python3.11 -I art/garden/make_sounds.py <folder>"""
import json
import os
import subprocess
import sys
import tempfile
import wave

import numpy as np

RATE, LAP, GAP = 44100, .12, .15                                          # LAP: how much of a loop is said again on either side of it
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "src", "assets", "garden")
# name: recording, from, to (seconds), lowest and highest pitch kept (Hz), how loud (RMS dB for loops, peak dB for the rest), evened out?
LOOPS = {
    "bees": (341639, 40.0, 44.0, 110, 9000, -20, True),
    "swarm": (788025, 30.0, 34.0, 90, 11000, -18, False),
    "spray": (801335, 22.0, 26.0, 900, 15000, -22, False),
    "ticking": (339509, 3.0, 5.5, 3200, 15000, -24, False),
    "pond": (249666, 3.0, 7.0, 450, 14000, -22, False),
    "birds": (157778, 47.0, 56.0, 1900, 13000, -26, False),
    "toy": (455105, 17.2, 19.8, 250, 12000, -20, True),
    "gravel": (17923, 1.9, 3.7, 350, 12000, -20, True),
    "grass": (364712, 2.8, 4.2, 600, 14000, -21, True),
    "digging": (696531, 7.2, 9.6, 60, 5000, -20, True),
}
ONCE = {
    "frog1": (188195, 2.25, 3.45, 300, 12000, -3), "frog2": (188195, 6.80, 8.05, 300, 12000, -3),
    "coo": (795558, 7.15, 8.05, 260, 1600, -3),
    "flap": (153277, .12, 1.05, 110, 12000, -3),
    "kick": (555042, 0, .22, 50, 14000, -3),
    "bounce": (650976, .78, 1.15, 50, 12000, -3),
    "net": (813410, 1.18, 1.9, 300, 15000, -3),
    "soil": (696531, 15.3, 16.1, 80, 12000, -3),
    "boing": (593480, 1.0, 1.75, 45, 9000, -3),
    "board1": (462317, 3.88, 4.03, 70, 9000, -3), "board2": (462317, 4.28, 4.43, 70, 9000, -3), "board3": (462317, 5.48, 5.63, 70, 9000, -3),
}


def recording(folder, number, spare):
    path = os.path.join(spare, f"{number}.wav")
    if not os.path.exists(path):
        subprocess.run(["afconvert", "-f", "WAVE", "-d", f"LEI16@{RATE}", "-c", "1", os.path.join(folder, f"{number}.mp3"), path], check=True)
    with wave.open(path) as w:
        return np.frombuffer(w.readframes(w.getnframes()), "<i2") / 32768


def between(a, low, high):
    """Only the pitches between these, fading out over a third of an octave or so."""
    pad = RATE // 4
    s, f = np.fft.rfft(np.pad(a, pad)), np.fft.rfftfreq(len(a) + 2 * pad, 1 / RATE) + 1e-9
    return np.fft.irfft(s / np.sqrt(1 + (low / f) ** 8) / np.sqrt(1 + (f / high) ** 8), len(a) + 2 * pad)[pad:-pad]


def even(a, over=.18):
    """The quiet parts brought up to the loud ones, so that a loop does not pulse."""
    n = int(over * RATE)
    size = np.sqrt(np.convolve(np.pad(a ** 2, n, mode="reflect"), np.hanning(2 * n + 1) / n, "same")[n:-n])
    return a / np.maximum(size, .08 * size.max())


def main(folder):
    parts, table, at = [], {}, 0
    with tempfile.TemporaryDirectory() as spare:
        def put(name, a, start, long, loop):
            nonlocal at
            table[name] = {"at": round((at + start) / RATE, 4), "long": round(long / RATE, 4), **({"loop": True} if loop else {})}
            for p in (a, np.zeros(int(GAP * RATE))):
                parts.append(p)
                at += len(p)
        parts.append(np.zeros(int(GAP * RATE)))
        at = len(parts[0])
        for name, (number, start, end, low, high, loud, level) in LOOPS.items():
            raw, n, mix = recording(folder, number, spare), int((end - start) * RATE), int(.35 * RATE)
            a = between(raw[int(start * RATE):int(start * RATE) + n + mix], low, high)
            assert len(a) == n + mix, name
            a = even(a) if level else a
            ramp = np.sin(np.linspace(0, np.pi / 2, mix))
            loop = a[:n].copy()
            loop[:mix] = a[:mix] * ramp + a[n:] * ramp[::-1]                 # its end runs into its start
            loop *= 10 ** (loud / 20) / np.sqrt((loop ** 2).mean())
            loop = np.tanh(loop / .8) * .8
            lap = int(LAP * RATE)
            put(name, np.concatenate([loop[-lap:], loop, loop[:lap]]), lap, n, True)
        for name, (number, start, end, low, high, loud) in ONCE.items():
            a = between(recording(folder, number, spare)[int(start * RATE):int(end * RATE)], low, high)
            first, last = int(.004 * RATE), min(len(a) // 3, int(.12 * RATE))
            a[:first] *= np.linspace(0, 1, first)
            a[-last:] *= np.cos(np.linspace(0, np.pi / 2, last))
            put(name, a * 10 ** (loud / 20) / np.abs(a).max(), 0, len(a), False)
        whole = np.concatenate(parts)
        assert np.abs(whole).max() < .99
        path = os.path.join(spare, "all.wav")
        with wave.open(path, "wb") as w:
            w.setnchannels(1), w.setsampwidth(2), w.setframerate(RATE)
            w.writeframes((whole * 32767).astype("<i2").tobytes())
        out = os.path.join(OUT, "garden-sounds.m4a")
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "56000", "-q", "127", "-s", "0", path, out], check=True)
    with open(os.path.join(OUT, "garden-sounds.json"), "w") as f:
        json.dump(table, f, separators=(",", ":"))
        f.write("\n")
    print(f"{at / RATE:.1f} s in {len(table)} sounds, {os.path.getsize(out) / 1e3:.0f} KB")


main(sys.argv[1])
