// SPDX-License-Identifier: GPL-3.0-only
import { rollingSeries } from './statistics.ts';
import type { Analysis } from './types.ts';
export function summaryObject(a: Analysis) { return { ...a, players: a.players.map(({ events, ...p }) => p) }; }
export const summaryJSON = (a: Analysis) => JSON.stringify(summaryObject(a), null, 2);
// Prevent spreadsheet formula evaluation in untrusted names and metadata.
export function csvCell(v: unknown): string {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[\s]*[=+@-]/.test(s))
        s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
}
const row = (values: unknown[]) => values.map(csvCell).join(',');
export function summaryCSV(a: Analysis): string {
    const keys = ['methodology', 'methodologyVersion', 'game', 'version', 'stage', 'date', 'partial', 'port', 'name', 'character', 'frames', 'seconds', 'totalInputs', 'digitalInputs', 'controlStickInputs', 'cStickInputs', 'totalApm', 'digitalApm', 'peak30Apm'];
    return '\uFEFF' + [row(keys), ...a.players.map(p => row([a.methodology.name, a.methodology.version, a.metadata.game, a.metadata.version, a.metadata.stage, a.metadata.date, a.partial, p.port, p.name, p.character, a.frames, a.seconds, p.total, p.digital, p.main, p.cstick, p.apm, p.digitalApm, p.peak30]))].join('\r\n');
}
export function timelineCSV(a: Analysis, seconds = 30): string {
    const series = a.players.map(p => rollingSeries(p.events, seconds));
    return '\uFEFF' + [row(['methodologyVersion', 'windowSeconds', 'timeSeconds', ...a.players.map(p => `${p.name} (P${p.port}) APM`)]), ...(series[0] ?? []).map((s, i) => row([a.methodology.version, seconds, s.frame / 60, ...series.map(v => v[i].apm)]))].join('\r\n');
}
export function readableSummary(a: Analysis): string { return `${a.partial ? 'PARTIAL · ' : ''}${a.metadata.game} · ${a.metadata.stage} · ${a.seconds.toFixed(2)} s\n${a.result}\n${a.players.map(p => `${p.name} (P${p.port}, ${p.character}): ${p.apm?.toFixed(1) ?? 'N/A'} APM · ${p.digitalApm?.toFixed(1) ?? 'N/A'} digital APM · ${p.total} inputs`).join('\n')}\n${a.methodology.name} v${a.methodology.version}; 60 FPS, analog triggers excluded.${a.warnings.length ? '\nWarnings: ' + a.warnings.join(' ') : ''}`; }
