// SPDX-License-Identifier: GPL-3.0-only
import { BUTTONS } from './controller.ts';
import type { ControllerState, InputDelta } from './types.ts';
export const THRESHOLD = 0.2875;
export function stickRegion(x: number, y: number): string {
    const a = x >= THRESHOLD ? 'E' : x <= -THRESHOLD ? 'W' : '';
    const b = y >= THRESHOLD ? 'N' : y <= -THRESHOLD ? 'S' : '';
    return b + a || 'Neutral';
}
export function detectInputs(before: ControllerState, now: ControllerState): InputDelta {
    if (!now.connected || !before.connected)
        return { digital: 0, main: 0, cstick: 0, buttons: [] };
    const buttons = BUTTONS.filter(([bit]) => (now.buttons & bit) && !(before.buttons & bit)).map(([, name]) => name);
    const main = stickRegion(now.mainX, now.mainY), c = stickRegion(now.cX, now.cY);
    return { digital: buttons.length, buttons,
        main: +(main !== 'Neutral' && main !== stickRegion(before.mainX, before.mainY)),
        cstick: +(c !== 'Neutral' && c !== stickRegion(before.cX, before.cY)) };
}
