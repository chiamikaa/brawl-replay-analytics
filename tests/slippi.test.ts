import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { detectInputs } from '../src/core/events.ts';
import { state } from './fixtures.ts';
// Run the actual pinned package, not a duplicate local reference algorithm.
const { InputComputer } = createRequire(import.meta.url)('@slippi/slippi-js');
test('cross-validation against actual Slippi 6.7.0 InputComputer minus trigger count', () => {
    const computer = new InputComputer();
    computer.setup({ players: [{ playerIndex: 0 }, { playerIndex: 1 }] });
    const frames: Record<number, unknown> = {};
    let digital = 0, main = 0, cstick = 0, previous = state();
    let seed = 0x12345678;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
    for (let frame = 0; frame < 5000; frame++) {
        const axes = [-.9, -.2875, -.1, 0, .1, .2875, .9], pick = () => axes[Math.floor(random() * axes.length)];
        const now = frame === 0 ? state() : state({ buttons: Math.floor(random() * 4096) & 0xf7f, mainX: pick(), mainY: pick(), cX: pick(), cY: pick(), analogL: random(), analogR: random() });
        const pre = { frame, physicalButtons: now.buttons, joystickX: now.mainX, joystickY: now.mainY, cStickX: now.cX, cStickY: now.cY, physicalLTrigger: now.analogL, physicalRTrigger: now.analogR };
        const entry = { frame, players: { 0: { pre }, 1: { pre } } };
        frames[frame] = entry;
        computer.processFrame(entry, frames);
        if (frame) {
            const d = detectInputs(previous, now);
            digital += d.digital;
            main += d.main;
            cstick += d.cstick;
        }
        previous = now;
    }
    const result = computer.fetch()[0];
    assert.equal(digital, result.buttonInputCount);
    assert.equal(main, result.joystickInputCount);
    assert.equal(cstick, result.cstickInputCount);
    assert.equal(digital + main + cstick, result.inputCount - result.triggerInputCount);
    assert.ok(result.triggerInputCount > 0);
});
