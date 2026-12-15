import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReplay, crc32, decodeFrames, LIMITS } from '../src/core/parser.ts';
import { analyzeReplay } from '../src/core/statistics.ts';
import { fixture, frameRaw, chunk, concat, jsonChunk, state } from './fixtures.ts';
test('CRC-32 standard vector', () => assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926));
test('compressed FRMS with nonconsecutive ports and held state across chunks', async () => {
    const a = analyzeReplay(await parseReplay(fixture({ ports: [2, 4], get: f => state({ buttons: f >= 59 ? 0x100 : 0 }) })));
    assert.deepEqual(a.players.map(p => [p.port, p.total, p.apm]), [[2, 1, 1], [4, 1, 1]]);
    assert.equal(a.partial, false);
    assert.equal(a.frames, 3600);
});
for (const ports of [[1, 3, 4], [1, 2, 3, 4]])
    test(`${ports.length} players get independent counts`, async () => {
        const a = analyzeReplay(await parseReplay(fixture({ ports, get: (f, p) => state({ buttons: f % 120 === p ? 0x100 : 0 }) })));
        assert.deepEqual(a.players.map(p => p.total), ports.map(() => 30));
    });
test('first recorded state is baseline and no Melee/countdown offset is applied', async () => {
    const a = analyzeReplay(await parseReplay(fixture({ get: () => state({ buttons: 0x100 }) })));
    assert.equal(a.frames, 3600);
    assert.equal(a.players[0].total, 0);
    assert.equal(a.firstFrame, 0);
});
test('game-set, unconfirmed tail and AFTR are excluded', async () => {
    const a = analyzeReplay(await parseReplay(fixture({ frames: 3600, end: { finalFrame: 3500, gameSetFrame: 3400 }, get: f => state({ buttons: f > 3400 ? 0x100 : 0 }), extra: [jsonChunk('AFTR', { buttons: [[1, 0x100]] })] })));
    assert.equal(a.frames, 3401);
    assert.equal(a.excludedTailFrames, 199);
    assert.equal(a.players[0].total, 0);
});
test('unconfirmed finalFrame -1 yields no playable frames', async () => {
    const a = analyzeReplay(await parseReplay(fixture({ frames: 60, end: { finalFrame: -1 } })));
    assert.equal(a.frames, 0);
    assert.equal(a.players[0].apm, null);
    assert.equal(a.players[0].peak30, null);
});
test('empty recordings safely yield zero duration', async () => { const a = analyzeReplay(await parseReplay(fixture({ frames: 0, end: null }))); assert.equal(a.frames, 0); assert.equal(a.seconds, 0); assert.deepEqual(a.players, []); });
test('missing metadata permits controller-only analysis', async () => { const a = analyzeReplay(await parseReplay(fixture({ info: null, frames: 60 }))); assert.equal(a.players[0].name, 'Player 1'); assert.equal(a.metadata.game, 'Unknown game'); });
test('unknown optional chunks and fighter memory are skipped without inflation', async () => {
    const raw = new Uint8Array([0, 1, 2]);
    const optional = chunk('FTRM', raw, false);
    new DataView(optional.buffer).setUint32(4, 1, true); // valid CRC but intentionally not deflate: unused
    const a = await parseReplay(fixture({ frames: 60, extra: [optional, chunk('ZZZZ', raw, false)] }));
    assert.equal(a.recordedFrames, 60);
});
test('higher minor accepted, unsupported major rejected', async () => {
    const b = fixture({ frames: 60 });
    new DataView(b.buffer).setUint16(10, 99, true);
    assert.equal((await parseReplay(b)).minor, 99);
    new DataView(b.buffer).setUint16(8, 2, true);
    await assert.rejects(parseReplay(b), /Unsupported.*major/);
});
test('invalid magic, truncated header and oversized files rejected', async () => {
    await assert.rejects(parseReplay(new Uint8Array(32)), /Not a/);
    await assert.rejects(parseReplay(new Uint8Array(4)), /Not a/);
    await assert.rejects(parseReplay(new Uint8Array(LIMITS.file + 1)), /64 MiB/);
});
test('CRC corruption rejected rather than silently analyzed', async () => { const b = fixture({ frames: 60 }); b[55] ^= 1; await assert.rejects(parseReplay(b), /CRC mismatch/); });
test('truncation salvages only complete chunks and marks partial', async () => {
    const b = fixture({ frames: 180 });
    const a = analyzeReplay(await parseReplay(b.subarray(0, b.length - 30)));
    assert.equal(a.partial, true);
    assert.equal(a.frames, 180);
    assert.ok(a.warnings.some(w => w.includes('Truncated')));
});
test('unknown critical chunks refused', async () => await assert.rejects(parseReplay(fixture({ frames: 60, extra: [chunk('ZZZZ', new Uint8Array(), false, true)] })), /critical/));
test('duplicate, gapped and changed-port frames refused', async () => {
    for (const [first, ports] of [[0, [1, 2]], [61, [1, 2]], [60, [1, 3]]] as const) {
        const extra = chunk('FRMS', frameRaw(first, 60, [...ports], () => state()));
        await assert.rejects(parseReplay(fixture({ frames: 60, extra: [extra] })), /overlap|gaps|mask/);
    }
});
test('bad chunk lengths, flags and decompression limits rejected', async () => {
    for (const [offset, value, pattern] of [[36, 4, /flags/], [44, 70000, /limit/]] as const) {
        const b = fixture({ frames: 60 });
        new DataView(b.buffer).setUint32(offset, value, true);
        await assert.rejects(parseReplay(b), pattern);
    }
});
test('bounded inflation rejects declared-size mismatch', async () => {
    const extra = chunk('FRMS', frameRaw(60, 60, [1, 2], () => state()), true);
    new DataView(extra.buffer).setUint32(12, 10, true);
    await assert.rejects(parseReplay(fixture({ frames: 60, extra: [extra] })), /zlib/);
});
test('FRMS validates reserved bytes, counts, masks, checksum parts', () => {
    for (const offset of [4, 6, 7]) {
        const b = frameRaw(0, 60, [1, 2], () => state());
        b[offset] = offset === 7 ? 1 : 0;
        assert.throws(() => decodeFrames(b), /header/);
    }
    assert.throws(() => decodeFrames(new Uint8Array(2)), /Truncated/);
    const b = frameRaw(0, 60, [1], () => state());
    b[b.length - 2] = 1;
    assert.throws(() => decodeFrames(b), /parts/);
});
test('invalid trailer checksum and target refused', async () => {
    const b = fixture({ frames: 60 });
    b[b.length - 1] ^= 1;
    await assert.rejects(parseReplay(b), /Trailer CRC/);
    const c = fixture({ frames: 60 }), at = c.length - 16, v = new DataView(c.buffer);
    v.setUint32(at + 4, 32, true);
    v.setUint32(at + 12, crc32(c.subarray(at, at + 12)), true);
    await assert.rejects(parseReplay(c), /Trailer does not/);
});
test('invalid metadata JSON and duplicate INFO rejected', async () => {
    const b = fixture({ frames: 60, extra: [jsonChunk('INFO', {})] });
    await assert.rejects(parseReplay(b), /misplaced INFO/);
    const header = fixture({ frames: 0, end: null, info: null });
    await assert.rejects(parseReplay(concat(header, chunk('INFO', new TextEncoder().encode('oops'), false))), /Invalid INFO/);
});
test('missing finalization marker is disclosed and marked partial', async () => { const a = analyzeReplay(await parseReplay(fixture({ frames: 60, end: { finalFrame: undefined } }))); assert.equal(a.partial, true); assert.ok(a.warnings.some(w => w.includes('finalization'))); });
test('contradictory ENDG boundaries are rejected', async () => {
    for (const end of [{ firstFrame: 1 }, { finalFrame: 99999 }, { finalFrame: -2 }]) {
        await assert.rejects(parseReplay(fixture({ frames: 60, end })), /ENDG/);
    }
});
test('older simulation metadata does not require fighter-memory chunks', async () => {
    const replay = await parseReplay(fixture({ frames: 60, info: { build: { sim: 1, game: 'RSBE01' } } }));
    const a = analyzeReplay(replay);
    assert.equal(a.frames, 60);
    assert.equal(a.players.length, 2);
    assert.equal(a.metadata.game, 'Unknown game');
});
