// SPDX-License-Identifier: GPL-3.0-only
// Browser adaptation of Brawl Online's GPL launcher replay readers.
import { extractMetadata, object } from './metadata.ts';
import type { FrameChunk, Json, Replay } from './types.ts';
export const LIMITS = { file: 64 * 1024 * 1024, chunks: 20000, frames: 216000, inflated: 64 * 1024 * 1024 };
const magic = [0x89, 0x42, 0x52, 0x50, 13, 10, 26, 10];
const caps: Record<string, number> = { INFO: 65536, SETP: 262144, FTSP: 16384, FRMS: 1048576, FTRM: 8388608, EVNT: 65536, ENDG: 16384, AFTR: 65536 };
const table = Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++)
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});
export function crc32(bytes: Uint8Array): number {
    let c = 0xffffffff;
    for (const b of bytes)
        c = table[(c ^ b) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}
const fail = (message: string): never => { throw new Error(message); };
async function inflateBounded(stored: Uint8Array, expected: number): Promise<Uint8Array> {
    const stream = new Blob([new Uint8Array(stored)]).stream().pipeThrough(new DecompressionStream('deflate'));
    const reader = stream.getReader(), out = new Uint8Array(expected);
    let n = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done)
                break;
            if (n + value.length > expected)
                fail('Decompression exceeded the declared size.');
            out.set(value, n);
            n += value.length;
        }
    }
    catch (e) {
        await reader.cancel().catch(() => { });
        throw e;
    }
    if (n !== expected)
        fail('Decompressed size does not match the chunk header.');
    return out;
}
export function decodeFrames(raw: Uint8Array): FrameChunk {
    if (raw.length < 10)
        fail('Truncated FRMS chunk.');
    const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), first = v.getUint32(0, true), count = v.getUint16(4, true), ports = raw[6];
    if (!count || count > 600 || !ports || (ports & 0xf0) || raw[7] !== 0 || first + count > LIMITS.frames)
        fail('Invalid FRMS header or frame limit.');
    const active = [1, 2, 3, 4].filter(p => ports & (1 << (p - 1)));
    const footer = 8 + active.length * count * 64 + count * 4;
    if (footer + 2 > raw.length)
        fail('Truncated FRMS controller/checksum records.');
    const parts = v.getUint16(footer, true);
    if (parts > count || footer + 2 + parts * 20 !== raw.length)
        fail('Invalid FRMS checksum-parts length.');
    const pads = new Map<number, Uint8Array>();
    let at = 8;
    for (const port of active) {
        const col = new Uint8Array(count * 64);
        for (let f = 0; f < count; f++)
            for (let k = 0; k < 64; k++) {
                const i = f * 64 + k;
                col[i] = raw[at++] ^ (f ? col[i - 64] : 0);
            }
        pads.set(port, col);
    }
    return { first, count, ports, pads };
}
export async function parseReplay(data: Uint8Array, progress: (fraction: number) => void = () => { }): Promise<Replay> {
    if (data.length > LIMITS.file)
        fail('Replay exceeds the 64 MiB file limit.');
    if (data.length < 32 || !magic.every((b, i) => data[i] === b))
        fail('Not a Brawl Online .brep replay.');
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (view.getUint16(8, true) !== 1)
        fail(`Unsupported replay major version ${view.getUint16(8, true)}.`);
    const header = view.getUint32(12, true);
    if (header < 32 || header > 4096 || header > data.length)
        fail('Invalid replay header size.');
    const four = (at: number) => String.fromCharCode(...data.subarray(at, at + 4));
    let endOffset = data.length, trailerAt = -1, trailerLast = -1;
    const warnings: string[] = [];
    if (view.getUint16(10, true) > 0)
        warnings.push('This replay uses a newer minor format version; its optional extensions are unverified.');
    if (data.length >= header + 16 && four(data.length - 16) === 'BRPT') {
        const t = data.length - 16;
        if (crc32(data.subarray(t, t + 12)) !== view.getUint32(t + 12, true))
            fail('Trailer CRC mismatch.');
        trailerAt = view.getUint32(t + 4, true);
        trailerLast = view.getUint32(t + 8, true);
        endOffset = t;
    }
    let off = header, n = 0, info: Json = {}, end: Json | null = null, endAt = -1, total = 0, inflated = 0, mask = 0;
    let sawInfo = false, sawEnd = false;
    const chunks: FrameChunk[] = [];
    while (off < endOffset) {
        if (++n > LIMITS.chunks)
            fail('Too many replay chunks.');
        if (endOffset - off < 20) {
            warnings.push('Truncated chunk header; only the complete prefix was analyzed.');
            break;
        }
        const at = off, type = four(off), flags = view.getUint32(off + 4, true), storedLen = view.getUint32(off + 8, true), rawLen = view.getUint32(off + 12, true), crc = view.getUint32(off + 16, true);
        off += 20;
        if (flags & ~3)
            fail(`Unsupported flags in ${type}.`);
        if (rawLen > (caps[type] ?? 1048576))
            fail(`${type} exceeds its decompression limit.`);
        if (storedLen > endOffset - off) {
            warnings.push(`Truncated ${type}; only the complete prefix was analyzed.`);
            break;
        }
        const stored = data.subarray(off, off + storedLen);
        off += storedLen;
        if (crc32(stored) !== crc)
            fail(`CRC mismatch in ${type}. The replay is corrupted.`);
        if (!(flags & 1) && storedLen !== rawLen)
            fail(`Invalid raw length in ${type}.`);
        if (!(type in caps) && (flags & 2))
            fail(`Unsupported critical chunk ${type}.`);
        if (sawEnd)
            fail('Unexpected chunk after ENDG.');
        // Fighter memory, setup, events and post-game controls are not needed. Their stored CRC is still checked.
        if (!['INFO', 'ENDG', 'FRMS'].includes(type)) {
            progress(off / data.length);
            continue;
        }
        inflated += rawLen;
        if (inflated > LIMITS.inflated)
            fail('Replay exceeds the cumulative analytics decompression limit.');
        let raw: Uint8Array;
        try {
            raw = flags & 1 ? await inflateBounded(stored, rawLen) : stored;
        }
        catch {
            fail(`Invalid or oversized zlib data in ${type}.`);
        }
        if (type === 'FRMS') {
            const c = decodeFrames(raw!);
            if (chunks.length && c.first !== chunks[0].first + total)
                fail('FRMS frames overlap or have gaps; duplicated rollback frames are not accepted.');
            if (chunks.length && c.ports !== mask)
                fail('Active port mask changed between FRMS chunks.');
            mask = c.ports;
            total += c.count;
            if (total > LIMITS.frames)
                fail('Replay exceeds one hour of recorded frames.');
            chunks.push(c);
        }
        else {
            let parsed: unknown;
            try {
                parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw!));
            }
            catch {
                fail(`Invalid ${type} JSON.`);
            }
            if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object')
                fail(`${type} must be a JSON object.`);
            if (type === 'INFO') {
                if (sawInfo || chunks.length)
                    fail('Duplicate or misplaced INFO.');
                sawInfo = true;
                info = object(parsed);
            }
            else {
                end = object(parsed);
                endAt = at;
                sawEnd = true;
            }
        }
        progress(off / data.length);
    }
    if (trailerAt !== -1 && (endAt !== trailerAt || !end || end.lastFrame !== trailerLast))
        fail('Trailer does not identify a matching ENDG chunk.');
    if (!sawInfo)
        warnings.push('Metadata is missing; controller ports provide player identities.');
    if (trailerAt === -1 || !end)
        warnings.push('Incomplete recording: no verified ENDG/trailer. Analysis covers complete recorded chunks only.');
    if (end && chunks.length) {
        if (typeof end.firstFrame === 'number' && end.firstFrame !== chunks[0].first)
            fail('ENDG firstFrame disagrees with FRMS.');
        if (typeof end.lastFrame === 'number' && end.lastFrame !== chunks[0].first + total - 1)
            fail('ENDG lastFrame disagrees with FRMS.');
        if (typeof end.finalFrame === 'number' && (end.finalFrame < -1 || end.finalFrame > chunks[0].first + total - 1 || !Number.isInteger(end.finalFrame)))
            fail('Invalid ENDG finalFrame.');
    }
    const partial = warnings.length > 0 || end?.complete === false;
    if (end?.complete === false)
        warnings.push('The recorder marked this replay incomplete.');
    const metadata = extractMetadata(info);
    if (metadata.game.startsWith('Unknown'))
        warnings.push('Game/mod identity is unverified; character and stage IDs may be shown.');
    return { uid: Array.from(data.subarray(16, 32), b => b.toString(16).padStart(2, '0')).join(''), minor: view.getUint16(10, true), info, end, metadata, chunks, warnings, partial, first: chunks[0]?.first ?? 0, recordedFrames: total };
}
