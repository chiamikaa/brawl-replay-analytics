// Synthetic binary fixtures. No recorded game data or original user replays.
import { deflateSync } from 'node:zlib';
import { crc32 } from '../src/core/parser.ts';
import type { ControllerState } from '../src/core/types.ts';
import { neutralController } from '../src/core/controller.ts';
export const state = (patch: Partial<ControllerState> = {}): ControllerState => ({ ...neutralController(), ...patch });
export function pad(s: ControllerState): Uint8Array {
    const b = new Uint8Array(64), v = new DataView(b.buffer);
    v.setUint32(0, s.buttons, false);
    [s.mainX, s.mainY, s.cX, s.cY].forEach((x, i) => v.setInt8(0x30 + i, Math.max(-128, Math.min(127, Math.round(x * 127)))));
    v.setUint8(0x34, Math.round(s.analogL * 255));
    v.setUint8(0x35, Math.round(s.analogR * 255));
    v.setInt8(0x38, s.connected ? 0 : -1);
    v.setUint32(0x3c, s.type, false);
    return b;
}
export const concat = (...parts: Uint8Array[]) => {
    const b = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let at = 0;
    for (const p of parts) {
        b.set(p, at);
        at += p.length;
    }
    return b;
};
export function chunk(type: string, raw: Uint8Array, compressed = true, critical = false): Uint8Array {
    const stored = compressed ? new Uint8Array(deflateSync(raw)) : raw, b = new Uint8Array(20), v = new DataView(b.buffer);
    b.set(new TextEncoder().encode(type));
    v.setUint32(4, (compressed ? 1 : 0) | (critical ? 2 : 0), true);
    v.setUint32(8, stored.length, true);
    v.setUint32(12, raw.length, true);
    v.setUint32(16, crc32(stored), true);
    return concat(b, stored);
}
export const jsonChunk = (type: string, value: unknown) => chunk(type, new TextEncoder().encode(JSON.stringify(value)), false);
export function frameRaw(first: number, count: number, ports: number[], get: (frame: number, port: number) => ControllerState): Uint8Array {
    const raw = new Uint8Array(8 + ports.length * count * 64 + count * 4 + 2), v = new DataView(raw.buffer);
    v.setUint32(0, first, true);
    v.setUint16(4, count, true);
    raw[6] = ports.reduce((m, p) => m | (1 << (p - 1)), 0);
    let at = 8;
    for (const port of ports) {
        let previous: Uint8Array = new Uint8Array(64);
        for (let f = 0; f < count; f++) {
            const now = pad(get(first + f, port));
            for (let k = 0; k < 64; k++)
                raw[at++] = now[k] ^ previous[k];
            previous = now;
        }
    }
    return raw;
}
export interface FixtureOptions {
    frames?: number;
    ports?: number[];
    first?: number;
    size?: number;
    get?: (f: number, p: number) => ControllerState;
    info?: unknown;
    end?: Record<string, unknown> | null;
    extra?: Uint8Array[];
    compress?: boolean;
    trailer?: boolean;
}
export function fixture(opts: FixtureOptions = {}): Uint8Array {
    const frames = opts.frames ?? 3600, ports = opts.ports ?? [1, 2], first = opts.first ?? 0, size = opts.size ?? 60;
    const header = new Uint8Array(32);
    header.set([0x89, 0x42, 0x52, 0x50, 13, 10, 26, 10]);
    new DataView(header.buffer).setUint16(8, 1, true);
    new DataView(header.buffer).setUint32(12, 32, true);
    const info = opts.info !== undefined ? opts.info : { build: { game: 'RSBE01', pplus: 'v3.2.1', sim: 2, gameBuild: 'Project+:' + '0'.repeat(32) }, stageId: 46, startTime: '2026-12-14T20:00:00Z', players: ports.map((port, i) => ({ port, displayName: ['Mint', 'Indigo', 'Amber', 'Rose'][i], characterId: [7, 19, 53, 51][i] })), session: { startFrame: 120 } };
    const parts = [header, ...(info === null ? [] : [jsonChunk('INFO', info)])];
    for (let f = 0; f < frames; f += size)
        parts.push(chunk('FRMS', frameRaw(first + f, Math.min(size, frames - f), ports, opts.get ?? (() => state())), opts.compress !== false, true));
    parts.push(...(opts.extra ?? []));
    if (opts.end !== null) {
        const last = first + frames - 1, end = { firstFrame: first, lastFrame: last, finalFrame: last, complete: true, endMethod: 'game', winnerPort: ports[0], ...opts.end };
        const offset = parts.reduce((s, p) => s + p.length, 0);
        parts.push(jsonChunk('ENDG', end));
        if (opts.trailer !== false) {
            const trailer = new Uint8Array(16), v = new DataView(trailer.buffer);
            trailer.set(new TextEncoder().encode('BRPT'));
            v.setUint32(4, offset, true);
            v.setUint32(8, Math.max(0, Number(end.lastFrame)), true);
            v.setUint32(12, crc32(trailer.subarray(0, 12)), true);
            parts.push(trailer);
        }
    }
    return concat(...parts);
}
