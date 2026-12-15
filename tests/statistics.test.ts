import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rollingSeries, peakRolling, analyzeReplay } from '../src/core/statistics.ts';
import { parseReplay } from '../src/core/parser.ts';
import { summaryCSV, summaryJSON, timelineCSV, readableSummary, csvCell } from '../src/core/export.ts';
import { extractMetadata } from '../src/core/metadata.ts';
import { fixture, state } from './fixtures.ts';
test('60 seconds idle produces 0 APM; 60 presses produce 60 APM', async () => {
    const idle = analyzeReplay(await parseReplay(fixture()));
    assert.equal(idle.players[0].apm, 0);
    const active = analyzeReplay(await parseReplay(fixture({ get: f => state({ buttons: f % 60 === 1 ? 0x100 : 0 }) })));
    assert.equal(active.players[0].apm, 60);
    assert.equal(active.players[0].digitalApm, 60);
});
test('rolling windows use complete windows and exact trailing counts', () => {
    const events = new Uint8Array(3600);
    events.fill(1);
    const series = rollingSeries(events, 30);
    assert.equal(series[28].apm, null);
    assert.equal(series[29].apm, 3600);
    assert.equal(series[59].apm, 3600);
    assert.equal(peakRolling(events), 3600);
    const short = new Uint8Array(1799);
    assert.equal(peakRolling(short), null);
    assert.ok(rollingSeries(short).every(p => p.apm === null));
    const edge = new Uint8Array(3601);
    edge[0] = 3;
    edge[1800] = 5;
    assert.equal(rollingSeries(edge, 30, 1)[1799].apm, 6);
    assert.equal(rollingSeries(edge, 30, 1)[1800].apm, 10);
    assert.equal(peakRolling(edge), 10);
});
test('rolling peak evaluates every frame, not only chart sample points', () => { const e = new Uint8Array(2000); e[100] = 1; e[1899] = 1; assert.equal(peakRolling(e), 4); });
test('malformed rolling window arguments refused', () => { assert.throws(() => rollingSeries(new Uint8Array(), 0)); assert.throws(() => rollingSeries(new Uint8Array(), 30, 0)); });
test('CSV and JSON retain methodology, identity, exact precision, and nullable peak', async () => {
    const a = analyzeReplay(await parseReplay(fixture({ frames: 100, get: f => state({ buttons: f === 5 ? 0x40 : 0 }) })));
    assert.equal(a.players[0].apm, 36);
    const j = JSON.parse(summaryJSON(a));
    assert.equal(j.methodology.version, '1.0.0');
    assert.equal(j.players[0].peak30, null);
    assert.equal('events' in j.players[0], false);
    assert.match(summaryCSV(a), /digitalInputs/);
    assert.match(timelineCSV(a), /windowSeconds/);
    assert.match(readableSummary(a), /analog triggers excluded/);
});
test('CSV escapes spreadsheet formulas and quotes', () => { assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"'); assert.equal(csvCell('hello,world'), '"hello,world"'); });
test('metadata uses gmCharacterKind and avoids unknown mod misidentification', () => {
    assert.equal(extractMetadata({ build: { pplus: 'v3.2.1' }, players: [{ port: 4, characterId: 53 }] }).players[0].character, 'Knuckles');
    const m = extractMetadata({ build: { game: 'RSBE01', gameBuild: 'CustomMod:abc' }, stageId: 46, players: [{ port: 2, characterId: 53 }] });
    assert.equal(m.game, 'Unknown mod (CustomMod)');
    assert.equal(m.players[0].character, 'Character #53');
    assert.equal(m.stage, 'Stage #46');
    assert.equal(extractMetadata({ build: { game: 'RSBE01' } }).game, 'Unknown game');
    assert.equal(extractMetadata({ gameType: 'Brawl', players: [{ port: 1, characterId: 53 }] }).players[0].character, 'Character #53');
});
test('metadata sanitizes controls, duplicate ports and invalid dates', () => { const m = extractMetadata({ startTime: 'bad', players: [{ port: 1, displayName: 'A\u202eB' }, { port: 1 }, { port: 9 }] }); assert.equal(m.date, null); assert.equal(m.players.length, 1); assert.equal(m.players[0].name, 'AB'); });
test('synthetic Brawl teams metadata and port-specific identities survive analysis', async () => {
    const a = analyzeReplay(await parseReplay(fixture({ ports: [1, 2, 3, 4], frames: 120, info: {
            gameType: 'Brawl', isTeams: true, stageId: 1,
            players: [1, 2, 3, 4].map(port => ({ port, displayName: `Team player ${port}`, characterId: port, teamId: port % 2 }))
        } })));
    assert.equal(a.metadata.game, 'Super Smash Bros. Brawl');
    assert.equal(a.metadata.teams, true);
    assert.deepEqual(a.players.map(p => p.team), [1, 0, 1, 0]);
});
