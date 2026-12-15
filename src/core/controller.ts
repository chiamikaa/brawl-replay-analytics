// SPDX-License-Identifier: GPL-3.0-only
// gfPadStatus field locations and controller semantics verified against Brawl Online
// core/include/BrawlOnline/Online/InputView.h; see docs/INVESTIGATION.md.
import type { ControllerState } from './types.ts';
export const BUTTONS: [
    number,
    string
][] = [
    [1, 'D-left'], [2, 'D-right'], [4, 'D-down'], [8, 'D-up'], [0x10, 'Z'],
    [0x20, 'R'], [0x40, 'L'], [0x100, 'A'], [0x200, 'B'], [0x400, 'X'], [0x800, 'Y'],
];
export const RECOGNIZED_MASK = BUTTONS.reduce((n, [bit]) => n | bit, 0); // 0xF7F, not 0xFFF
export function decodeController(pad: Uint8Array, offset = 0): ControllerState {
    if (offset < 0 || offset + 64 > pad.length)
        throw new Error('Truncated controller record.');
    const v = new DataView(pad.buffer, pad.byteOffset + offset, 64);
    const type = v.getUint32(0x3c, false);
    // Other controller families carry aliased button words and different axis scales.
    // Refuse rather than silently apply GameCube semantics to them.
    if (v.getInt8(0x38) === 0 && type !== 0)
        throw new Error(`Controller type ${type} is not yet verified. GameCube-compatible records are required.`);
    return { buttons: v.getUint32(0, false) & RECOGNIZED_MASK,
        mainX: v.getInt8(0x30) / 127, mainY: v.getInt8(0x31) / 127,
        cX: v.getInt8(0x32) / 127, cY: v.getInt8(0x33) / 127,
        analogL: v.getUint8(0x34) / 255, analogR: v.getUint8(0x35) / 255,
        connected: v.getInt8(0x38) === 0, type };
}
export const neutralController = (): ControllerState => ({ buttons: 0, mainX: 0, mainY: 0, cX: 0, cY: 0, analogL: 0, analogR: 0, connected: true, type: 0 });
