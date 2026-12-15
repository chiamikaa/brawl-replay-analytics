import { mkdir, writeFile } from 'node:fs/promises';
import { fixture, state } from '../tests/fixtures.ts';
await mkdir('test-artifacts/batch', { recursive: true });
const cases = [
    { name: 'chia-short', frames: 3600, people: [['Chia', 'chia', 'CHIA#1'], ['Rival A', 'a', 'A#1']], period: 30 },
    { name: 'chia-long', frames: 10800, people: [['Rival B', 'b', 'B#1'], ['Chia', 'chia', 'CHIA#1']], period: 60 },
    { name: 'chia-third', frames: 1800, people: [['Chia renamed', 'chia', 'CHIA#1'], ['Rival A', 'a', 'A#1']], period: 40 },
    { name: 'unrelated', frames: 1800, people: [['Other C', 'c', 'C#1'], ['Other D', 'd', 'D#1']], period: 45 },
    { name: 'tie-one', frames: 3600, people: [['Chia', 'chia', 'CHIA#1'], ['Same rival', 'rival', 'RIVAL#1']], period: 30 },
    { name: 'tie-two', frames: 3600, people: [['Same rival', 'rival', 'RIVAL#1'], ['Chia', 'chia', 'CHIA#1']], period: 60 },
];
for (const c of cases) {
    const bytes = fixture({ frames: c.frames, get: (f, p) => state({ buttons: f % c.period === p ? 0x100 : 0 }), info: { build: { pplus: 'v3.2.1' }, stageId: 1, players: c.people.map(([displayName, uid, connectCode], i) => ({ port: i + 1, displayName, uid, connectCode, characterId: i ? 19 : 7 })) } });
    await writeFile(`test-artifacts/batch/${c.name}.brep`, bytes);
}
console.log('Generated synthetic batch fixtures.');
await writeFile('test-artifacts/batch/chia-partial.brep', fixture({ frames: 1800, end: null, get: f => state({ buttons: f % 40 === 1 ? 0x100 : 0 }), info: { build: { pplus: 'v3.2.1' }, players: [{ port: 1, displayName: 'Chia', uid: 'chia', connectCode: 'CHIA#1', characterId: 7 }] } }));
await writeFile('test-artifacts/batch/invalid.brep', 'invalid replay');
