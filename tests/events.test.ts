import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectInputs, stickRegion } from '../src/core/events.ts';
import { decodeController, RECOGNIZED_MASK } from '../src/core/controller.ts';
import { state, pad } from './fixtures.ts';
test('digital press, hold, release, repeat and simultaneous inputs', () => {
    const a = state(), b = state({ buttons: 0x100 }), c = state({ buttons: 0x340 });
    assert.equal(detectInputs(a, b).digital, 1);
    assert.equal(detectInputs(b, b).digital, 0);
    assert.equal(detectInputs(b, a).digital, 0);
    assert.equal(detectInputs(a, c).digital, 3);
    assert.equal(detectInputs(c, b).digital, 0);
    assert.equal(detectInputs(a, b).digital, 1);
});
for (const [x, y, region] of [[0, 0, 'Neutral'], [0.2, -0.2, 'Neutral'], [0, 0.2875, 'N'], [0.2875, 0.2875, 'NE'], [0.2875, 0, 'E'], [0.2875, -0.2875, 'SE'], [0, -0.2875, 'S'], [-0.2875, -0.2875, 'SW'], [-0.2875, 0, 'W'], [-0.2875, 0.2875, 'NW']] as const) {
    test(`stick region ${region} at (${x}, ${y})`, () => assert.equal(stickRegion(x, y), region));
}
test('stick sample sequence yields exactly four inputs', () => {
    const sequence = [[0, 0], [.2, 0], [.4, 0], [.9, 0], [.85, .2], [.85, .4], [.1, .9], [0, 0], [0, .9]];
    let count = 0;
    for (let i = 1; i < sequence.length; i++)
        count += detectInputs(state({ mainX: sequence[i - 1][0], mainY: sequence[i - 1][1] }), state({ mainX: sequence[i][0], mainY: sequence[i][1] })).main;
    assert.equal(count, 4);
});
test('both sticks count independently; same-region, neutral returns and drift do not', () => {
    assert.deepEqual(detectInputs(state(), state({ mainX: .4, cY: .5 })), { digital: 0, main: 1, cstick: 1, buttons: [] });
    assert.equal(detectInputs(state({ mainX: .4 }), state({ mainX: .9, mainY: .2 })).main, 0);
    assert.equal(detectInputs(state({ mainX: .4 }), state()).main, 0);
    assert.equal(detectInputs(state(), state({ mainX: .2874999, mainY: -.2874999 })).main, 0);
});
test('partial analog triggers, pressure changes, and releases never count', () => {
    for (const pressure of [.1, .3, .7, 1])
        assert.equal(detectInputs(state(), state({ analogL: pressure, analogR: pressure })).digital, 0);
    assert.equal(detectInputs(state({ buttons: 0x60, analogL: .4 }), state({ buttons: 0x60, analogL: 1 })).digital, 0);
    assert.equal(detectInputs(state({ buttons: 0x60, analogL: 1 }), state()).digital, 0);
});
for (const [buttons, expected] of [[0x40, 1], [0x20, 1], [0x60, 2]])
    test(`digital trigger ${buttons.toString(16)} counts ${expected}`, () => {
        assert.equal(detectInputs(state(), state({ buttons, analogL: 1, analogR: 1 })).digital, expected);
        assert.equal(detectInputs(state(), state({ buttons })).digital, expected); // equivalent mapped digital presses
    });
test('decodes big-endian gfPadStatus, signed axes, triggers, error and type', () => {
    const decoded = decodeController(pad(state({ buttons: 0x1160, mainX: -1, mainY: 1, cX: -.5, analogL: 1 })));
    assert.equal(decoded.buttons, 0x160);
    assert.equal(decoded.mainX, -1);
    assert.equal(decoded.mainY, 1);
    assert.equal(decoded.analogL, 1);
    assert.equal(RECOGNIZED_MASK, 0xf7f);
    assert.equal(decodeController(pad(state({ connected: false }))).connected, false);
    assert.throws(() => decodeController(new Uint8Array(63)), /Truncated/);
});
test('reserved bits and Start are excluded', () => assert.equal(decodeController(pad(state({ buttons: 0xfffff080 }))).buttons, 0));
test('unverified controller types fail explicitly', () => {
    for (const type of [1, 2, 3, 4])
        assert.throws(() => decodeController(pad(state({ type }))), /not yet verified/);
});
test('disconnect and reconnect establish a baseline', () => { assert.equal(detectInputs(state({ connected: false }), state({ buttons: 0x100 })).digital, 0); assert.equal(detectInputs(state(), state({ connected: false, buttons: 0x100 })).digital, 0); });
