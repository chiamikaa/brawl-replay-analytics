// SPDX-License-Identifier: GPL-3.0-only
import { decodeController } from './controller.ts';
import { detectInputs, THRESHOLD } from './events.ts';
import { integer } from './metadata.ts';
import type { Analysis, ControllerState, PlayerStats, Replay } from './types.ts';
export const METHODOLOGY = { name: 'Slippi-derived APM, adapted for Brawl and Project+', version: '1.0.0', fps: 60, threshold: THRESHOLD, initialState: 'First recorded state is a baseline; reconnects are baselines.' };
export function rollingSeries(events: Uint8Array, seconds = 30, step = 60): {
    frame: number;
    apm: number | null;
}[] {
    if (![5, 10, 30, 60].includes(seconds) || !Number.isInteger(step) || step < 1)
        throw new Error('Invalid rolling window or sample step.');
    const width = seconds * 60;
    let sum = 0;
    const out: {
        frame: number;
        apm: number | null;
    }[] = [];
    for (let f = 0; f < events.length; f++) {
        sum += events[f];
        if (f >= width)
            sum -= events[f - width];
        if ((f + 1) % step === 0 || f === events.length - 1)
            out.push({ frame: f + 1, apm: f + 1 >= width ? sum * 3600 / width : null });
    }
    return out;
}
export function peakRolling(events: Uint8Array, seconds = 30): number | null {
    const width = seconds * 60;
    if (events.length < width)
        return null;
    let sum = 0, peak = 0;
    for (let f = 0; f < events.length; f++) {
        sum += events[f];
        if (f >= width)
            sum -= events[f - width];
        if (f + 1 >= width)
            peak = Math.max(peak, sum);
    }
    return peak * 3600 / width;
}
export function analyzeReplay(replay: Replay): Analysis {
    const warnings = [...replay.warnings], end = replay.end;
    const recordedLast = replay.first + replay.recordedFrames - 1;
    const finalFrame = integer(end?.finalFrame, -1, 216000), gameSet = integer(end?.gameSetFrame, 0, 216000);
    let last = recordedLast, partial = replay.partial;
    if (finalFrame !== null)
        last = Math.min(last, finalFrame);
    else if (end) {
        warnings.push('No finalFrame marker: finalization cannot be verified; recorded frames were used.');
        partial = true;
    }
    if (gameSet !== null)
        last = Math.min(last, gameSet);
    const frames = Math.max(0, last - replay.first + 1), ports = [...(replay.chunks[0]?.pads.keys() ?? [])];
    const players: PlayerStats[] = ports.map(port => ({ ...(replay.metadata.players.find(p => p.port === port) ?? { port, name: `Player ${port}`, character: 'Unknown character', characterId: null, team: null }), digital: 0, main: 0, cstick: 0, total: 0, apm: null, digitalApm: null, peak30: null, buttonCounts: {}, events: new Uint8Array(frames), disconnectedFrames: 0 }));
    const previous = new Map<number, ControllerState>();
    for (const chunk of replay.chunks) {
        for (let f = 0; f < chunk.count; f++) {
            const index = chunk.first + f - replay.first;
            if (index >= frames)
                break;
            for (const p of players) {
                const state = decodeController(chunk.pads.get(p.port)!, f * 64), before = previous.get(p.port);
                if (!state.connected)
                    p.disconnectedFrames++;
                if (before) {
                    const d = detectInputs(before, state);
                    p.digital += d.digital;
                    p.main += d.main;
                    p.cstick += d.cstick;
                    p.events[index] = d.digital + d.main + d.cstick;
                    for (const name of d.buttons)
                        p.buttonCounts[name] = (p.buttonCounts[name] ?? 0) + 1;
                }
                previous.set(p.port, state);
            }
        }
    }
    for (const p of players) {
        p.total = p.digital + p.main + p.cstick;
        p.apm = frames ? p.total * 3600 / frames : null;
        p.digitalApm = frames ? p.digital * 3600 / frames : null;
        p.peak30 = peakRolling(p.events);
        if (p.disconnectedFrames)
            warnings.push(`Port ${p.port}: ${p.disconnectedFrames} disconnected frames; reconnect state was not counted as a new input.`);
    }
    if (replay.first > 0) {
        warnings.push('Recording starts after session frame 0; results cover the recorded interval only.');
        partial = true;
    }
    const winner = integer(end?.winnerPort, 1, 4), winnerName = players.find(p => p.port === winner)?.name;
    return { methodology: METHODOLOGY, metadata: replay.metadata, uid: replay.uid, format: `1.${replay.minor}`, frames, firstFrame: replay.first, lastFrame: frames ? last : replay.first - 1, recordedFrames: replay.recordedFrames, excludedTailFrames: replay.recordedFrames - frames, seconds: frames / 60, players, warnings, partial,
        result: end?.winnerPort === 'draw' ? 'Draw' : winnerName ? `${winnerName} won` : end ? `Result unavailable (${String(end.endMethod ?? 'unknown ending').slice(0, 40)})` : 'Result unavailable' };
}
