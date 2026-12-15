"""Cross-check a synthetic browser JSON export using upstream's real Python decoder.

Usage: python scripts/compare-upstream.py <upstream-checkout> <synthetic.brep> <summary.json>
Only reads all arguments. Never modifies upstream or replay files.
"""
import importlib.util
import json
from pathlib import Path
import struct
import sys

upstream, fixture, exported = map(Path, sys.argv[1:4])
spec = importlib.util.spec_from_file_location("upstream_replay", upstream / "harness/ppharness/replay.py")
module = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = module
spec.loader.exec_module(module)
replay = module.read(fixture)
summary = json.loads(exported.read_text(encoding="utf-8-sig"))

def region(x, y):
    return ((x >= .2875) - (x <= -.2875), (y >= .2875) - (y <= -.2875))

for player in summary["players"]:
    port = player["port"] - 1
    digital = main = cstick = 0
    previous = None
    for frame in range(summary["firstFrame"], summary["lastFrame"] + 1):
        pad = replay.pad(frame, port)
        buttons = struct.unpack_from(">I", pad)[0] & 0xF7F
        axes = [value / 127 for value in struct.unpack_from("4b", pad, 0x30)]
        now = (buttons, region(*axes[:2]), region(*axes[2:]), pad[0x38] == 0)
        if previous and previous[3] and now[3]:
            digital += ((~previous[0]) & buttons).bit_count()
            main += now[1] != previous[1] and now[1] != (0, 0)
            cstick += now[2] != previous[2] and now[2] != (0, 0)
        previous = now
    actual = (digital, main, cstick)
    expected = (player["digital"], player["main"], player["cstick"])
    assert actual == expected, (player["port"], actual, expected)
    print(f"Port {port + 1}: upstream Python decoder agrees: digital={digital}, main={main}, cstick={cstick}")
