// SPDX-License-Identifier: GPL-3.0-only
import { csvCell } from './export.ts';
import type { BatchReport } from './batch.ts';
export const batchJSON = (r: BatchReport) => JSON.stringify(r, null, 2);
export function batchCSV(r: BatchReport): string {
    const context = [r.submitted, r.eligible, r.matched, r.unmatched, r.duplicates, r.partialsExcluded];
    const row = (v: unknown[], withContext = true) => (withContext ? [...v, ...context] : v).map(csvCell).join(',');
    const headers = ['rowType', 'methodologyVersion', 'player', 'identityBasis', 'file', 'game', 'character', 'date', 'partial', 'games', 'frames', 'seconds', 'totalInputs', 'digitalInputs', 'controlStickInputs', 'cStickInputs', 'weightedApm', 'digitalApm', 'best30SecondApm', 'submittedFiles', 'eligibleGames', 'matchedGames', 'unmatchedGames', 'duplicateFiles', 'partialsExcluded'];
    const totals = r.totals;
    return '\uFEFF' + [row(headers, false), row(['overall', r.methodology.version, r.player.name, r.player.basis, '', '', '', '', r.games.some(g => g.partial), r.matched, totals.frames, totals.seconds, totals.total, totals.digital, totals.main, totals.cstick, totals.apm, totals.digitalApm, totals.peak30]), ...r.characters.map(c => row(['character', r.methodology.version, r.player.name, r.player.basis, '', c.game, c.character, '', r.games.some(g => g.game === c.game && g.character === c.character && g.partial), c.games, c.frames, c.seconds, c.total, c.digital, c.main, c.cstick, c.apm, c.digitalApm, c.peak30])), ...r.games.map(g => row(['game', r.methodology.version, r.player.name, r.player.basis, g.fileName, g.game, g.character, g.date, g.partial, 1, g.frames, g.seconds, g.total, g.digital, g.main, g.cstick, g.apm, g.digitalApm, g.peak30]))].join('\r\n');
}
export function batchText(r: BatchReport): string {
    return `${r.player.name} — ${r.matched} matched games (${r.submitted} files selected)\nOverall APM (time-weighted): ${r.totals.apm.toFixed(1)}\nDigital APM: ${r.totals.digitalApm.toFixed(1)}\n${r.totals.total} inputs over ${(r.totals.seconds / 60).toFixed(2)} playable minutes\nMedian match APM: ${r.medianGameApm.toFixed(1)}; range ${r.minGameApm.toFixed(1)}–${r.maxGameApm.toFixed(1)}\nBest complete 30s APM: ${r.totals.peak30?.toFixed(1) ?? 'Unavailable'}\n${r.duplicates} duplicate files; ${r.partialsExcluded} partial recordings excluded; ${r.unmatched} eligible games without an unambiguous match.\n${r.methodology.name} v${r.methodology.version}\n${r.notes.join('\n')}${r.issues.length ? '\nFile notes: ' + r.issues.map(i => `${i.fileName}: ${i.reason}`).join('; ') : ''}`;
}
