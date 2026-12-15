import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactGame, selectBatch, reportFor, BATCH_LIMIT } from '../src/core/batch.ts';
import { batchCSV, batchJSON, batchText } from '../src/core/batch-export.ts';
import { parseReplay } from '../src/core/parser.ts';
import { analyzeReplay } from '../src/core/statistics.ts';
import type { BatchGame, CompactPlayer } from '../src/core/batch.ts';
import { fixture } from './fixtures.ts';
const base = analyzeReplay(await parseReplay(fixture({ frames: 60 })));
let serial = 0;
function player(name: string, uid = '', connectCode = '', total = 60, character = 'Fox'): CompactPlayer {
    return { name, identityName: name, uid, connectCode, port: 1, character, characterId: 7, team: null, digital: total, main: 0, cstick: 0, total, apm: total, digitalApm: total, peak30: 120, buttonCounts: { A: total }, disconnectedFrames: 0 };
}
function game(players: CompactPlayer[], frames = 3600, patch: Partial<BatchGame> = {}): BatchGame {
    const id = ++serial;
    return { ...compactGame(base, `match-${id}.brep`, `content-${id}`), frames, seconds: frames / 60, players: players.map((p, i) => ({ ...p, port: i + 1 })), ...patch };
}
test('metadata preserves stable UID, connect code and original display name', async () => {
    const replay = await parseReplay(fixture({ frames: 60, info: { players: [{ port: 1, displayName: 'Chia', uid: 'account-1', connectCode: 'CHIA#1' }] } }));
    assert.equal(replay.metadata.players[0].uid, 'account-1');
    assert.equal(replay.metadata.players[0].connectCode, 'CHIA#1');
    assert.equal(replay.metadata.players[0].identityName, 'Chia');
});
test('unique most-frequent player is automatically chosen even if absent from one game', () => {
    const selection = selectBatch([game([player('Chia', 'chia'), player('A', 'a')]), game([player('Chia', 'chia'), player('B', 'b')]), game([player('C', 'c'), player('D', 'd')])]);
    const report = reportFor(selection);
    assert.equal(report.player.name, 'Chia');
    assert.equal(report.matched, 2);
    assert.equal(report.unmatched, 1);
    assert.equal(report.eligible, 3);
});
test('APM is time-weighted, while the median is explicitly per-game', () => {
    const a = player('Chia', 'chia', '', 120), b = player('Chia', 'chia', '', 180);
    a.digital = 40;
    a.main = 60;
    a.cstick = 20;
    b.digital = 90;
    b.main = 60;
    b.cstick = 30;
    a.peak30 = 300;
    b.peak30 = 100;
    const report = reportFor(selectBatch([game([a], 3600), game([b], 10800)]));
    assert.equal(report.totals.apm, 75);
    assert.equal(report.totals.digitalApm, 32.5);
    assert.equal(report.totals.total, 300);
    assert.equal(report.totals.seconds, 240);
    assert.equal(report.medianGameApm, 90);
    assert.equal(report.minGameApm, 60);
    assert.equal(report.maxGameApm, 120);
    assert.equal(report.totals.peak30, 300);
});
test('equal leaders require explicit selection; no arbitrary tie winner', () => {
    const s = selectBatch([game([player('Chia', 'chia'), player('Rival', 'rival')]), game([player('Chia', 'chia'), player('Rival', 'rival')])]);
    assert.equal(s.leaders.length, 2);
    assert.throws(() => reportFor(s), /tie/);
    assert.equal(reportFor(s, 'uid:rival').player.name, 'Rival');
    assert.throws(() => reportFor(s, 'uid:missing'), /Choose/);
});
test('no recurring player gives an error, including all unique one-off players', () => {
    const s = selectBatch([game([player('A', 'a'), player('B', 'b')]), game([player('C', 'c'), player('D', 'd')])]);
    assert.match(s.error!, /No recurring/);
    assert.equal(s.leaders.length, 0);
    assert.throws(() => reportFor(s), /No recurring/);
});
test('generic port fallback names do not count as identity', () => {
    const unknown = player('Player 1');
    delete unknown.identityName;
    assert.match(selectBatch([game([unknown]), game([unknown])]).error!, /No recurring/);
});
test('UID follows the player through renamed display names and changed ports', () => {
    const a = game([player('Chia', 'same'), player('Other', 'other')]), b = game([player('New rival', 'new'), player('Renamed', 'same')]);
    const report = reportFor(selectBatch([a, b]));
    assert.deepEqual(report.player.names, ['Chia', 'Renamed']);
    assert.deepEqual(report.games.map(g => g.port), [1, 2]);
    assert.ok(report.notes.some(n => n.includes('multiple display names')));
});
test('same display name with different UIDs never merges', () => {
    const s = selectBatch([game([player('Chia', 'account-a')]), game([player('Chia', 'account-b')])]);
    assert.equal(s.candidates.length, 2);
    assert.ok(s.error);
});
test('UID/code bridge recovers a missing UID and code matching ignores case', () => {
    const s = selectBatch([game([player('Chia', 'account', 'CHIA#1')]), game([player('Chia renamed', '', 'chia#1')])]);
    assert.equal(reportFor(s).matched, 2);
    assert.equal(s.leaders[0].key, 'uid:account');
});
test('a shared name-only fallback bridges only one unambiguous strong identity', () => {
    const s = selectBatch([game([player('Chia', 'account')]), game([player('  CHIA  ')])]);
    const r = reportFor(s);
    assert.equal(r.matched, 2);
    assert.ok(r.notes.some(n => n.includes('display-name fallback')));
});
test('ambiguous name-only metadata never guesses which same-name account it belongs to', () => {
    const s = selectBatch([game([player('Chia', 'a')]), game([player('Chia', 'b')]), game([player('Chia')])]);
    assert.equal(s.candidates.length, 2);
    assert.ok(s.error);
});
test('name fallback normalizes whitespace, case and Unicode, with an explicit warning', () => {
    const r = reportFor(selectBatch([game([player('Ｃｈｉａ')]), game([player(' chia ')])]));
    assert.equal(r.player.basis, 'name');
    assert.ok(r.notes.some(n => n.includes('Different people')));
});
test('conflicting UID owners of a code do not absorb code-only records', () => {
    const s = selectBatch([game([player('A', 'a', 'SAME#1')]), game([player('B', 'b', 'SAME#1')]), game([player('Unknown', '', 'SAME#1')])]);
    assert.equal(s.candidates.length, 2);
    assert.ok(s.error);
});
test('multiple matching ports in one game count as ambiguous, not extra appearances', () => {
    const s = selectBatch([game([player('Chia', 'same'), player('Chia', 'same')]), game([player('Chia', 'same')])]);
    assert.equal(s.candidates[0].appearances, 1);
    assert.ok(s.issues.some(i => i.reason.includes('multiple ports')));
    assert.ok(s.error);
});
test('duplicate match UIDs are removed, retaining the complete longer recording', () => {
    const id = 'a'.repeat(32), a = game([player('Chia', 'same')], 3600, { uid: id, partial: true }), b = game([player('Chia', 'same')], 7200, { uid: id }), c = game([player('Chia', 'same')]);
    const s = selectBatch([a, b, c]);
    assert.equal(s.duplicates, 1);
    assert.equal(s.games.length, 2);
    assert.equal(s.games[0].fileName, b.fileName);
    assert.equal(reportFor(s).totals.frames, 10800);
});
test('identical content is deduplicated when UID is missing or all zero', () => {
    const a = game([player('Chia', 'same')]), b = { ...a, fileName: 'renamed-copy.brep' };
    const s = selectBatch([a, b]);
    assert.equal(s.duplicates, 1);
    assert.ok(s.error);
});
test('partial recordings default to excluded and are disclosed when included', () => {
    const a = game([player('Chia', 'same')], 3600, { partial: true }), b = game([player('Chia', 'same')]);
    const s = selectBatch([a, b]);
    assert.equal(s.partialsExcluded, 1);
    assert.ok(s.error);
    const r = reportFor(selectBatch([a, b], [], true));
    assert.equal(r.matched, 2);
    assert.ok(r.notes.some(n => n.includes('Partial recordings are included')));
});
test('bad files and zero-duration games cannot bias rates', () => {
    const s = selectBatch([game([player('Chia', 'same')]), game([player('Chia', 'same')]), game([player('Chia', 'same')], 0)], [{ fileName: 'bad.brep', reason: 'CRC mismatch' }]);
    assert.equal(reportFor(s).totals.apm, 60);
    assert.equal(s.submitted, 4);
    assert.equal(s.issues.length, 2);
});
test('character averages are time-weighted and game types stay separate', () => {
    const a = game([player('Chia', 'same', '', 120, 'Fox')]), b = game([player('Chia', 'same', '', 180, 'Fox')], 10800), c = game([player('Chia', 'same', '', 90, 'Marth')]);
    const report = reportFor(selectBatch([a, b, c]));
    assert.equal(report.characters[0].apm, 75);
    assert.equal(report.characters[0].games, 2);
    assert.equal(report.characters[1].character, 'Marth');
});
test('peak remains unavailable when every match is shorter than 30 seconds', () => {
    const p = player('Chia', 'same');
    p.peak30 = null;
    const r = reportFor(selectBatch([game([p], 600), game([p], 600)]));
    assert.equal(r.totals.peak30, null);
});
test('batch limit enforces 2–50 and exactly 50 is supported', () => {
    assert.equal(BATCH_LIMIT, 50);
    assert.throws(() => selectBatch([]), /at least two/);
    assert.throws(() => selectBatch([game([player('A')])]), /at least two/);
    const games = Array.from({ length: 50 }, () => game([player('Chia', 'same')]));
    assert.equal(reportFor(selectBatch(games)).matched, 50);
    assert.throws(() => selectBatch([...games, game([player('Chia', 'same')])]), /at most 50/);
});
test('batch reports retain methodology and exclude event arrays', () => {
    const r = reportFor(selectBatch([game([player('Chia', 'same')]), game([player('Chia', 'same')])]));
    const json = JSON.parse(batchJSON(r));
    assert.equal(json.schemaVersion, '1.0.0');
    assert.equal(json.methodology.version, '1.0.0');
    assert.equal('events' in json.games[0], false);
    assert.match(batchCSV(r), /"overall"/);
    assert.match(batchCSV(r), /"character"/);
    assert.match(batchText(r), /time-weighted/);
});
test('batch CSV escapes untrusted names and filenames', () => {
    const r = reportFor(selectBatch([game([player('=formula', 'same')], 3600, { fileName: '=file.brep' }), game([player('=formula', 'same')])]));
    assert.match(batchCSV(r), /"'=formula"/);
    assert.match(batchCSV(r), /"'=file.brep"/);
});
test('different methodology versions cannot be aggregated', () => {
    const a = game([player('Chia', 'same')]), b = game([player('Chia', 'same')]);
    b.methodology = { ...b.methodology, version: '2.0.0' };
    assert.throws(() => reportFor(selectBatch([a, b])), /different calculation/);
});
test('stable identity prefers a real display name over an earlier missing-name fallback', () => {
    const unnamed = player('Player 1', 'same');
    unnamed.identityName = '';
    const r = reportFor(selectBatch([game([unnamed]), game([player('Chia', 'same')])]));
    assert.equal(r.player.name, 'Chia');
});
test('character tables keep same-named characters in different games separate', () => {
    const a = game([player('Chia', 'same')]), b = game([player('Chia', 'same')]);
    b.metadata = { ...b.metadata, game: 'Super Smash Bros. Brawl' };
    const r = reportFor(selectBatch([a, b]));
    assert.equal(r.characters.length, 2);
    assert.deepEqual(r.characters.map(c => c.games), [1, 1]);
});
test('batch CSV includes selection and exclusion counts in every data row', () => {
    const r = reportFor(selectBatch([game([player('Chia', 'same')]), game([player('Chia', 'same')])], [{ fileName: 'bad.brep', reason: 'Corrupt' }]));
    const rows = batchCSV(r).split('\r\n');
    assert.match(rows[0], /submittedFiles/);
    assert.ok(rows.slice(1).every(row => row.endsWith('"3","2","2","0","0","0"')));
});
test('metadata keeps the full bounded upstream UID instead of truncating at display-text length', async () => {
    const uid = 'a'.repeat(120);
    const r = await parseReplay(fixture({ frames: 60, info: { players: [{ port: 1, uid, displayName: 'Chia' }] } }));
    assert.equal(r.metadata.players[0].uid, uid);
});
